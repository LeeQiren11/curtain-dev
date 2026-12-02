-- =====================================================================
-- 0013_order_payment_account_gate.sql  下单的收款账户闸门（阶段 B 数据库层保护）
--
-- 背景：阶段 B 打开下单入口后，网页层（apps/web/lib/payments/accounts.ts 的
-- isUsableAccount）会过滤掉占位账户，但数据库函数 fn_create_order 此前只检查
-- 国家是否 enabled，没有检查收款账户。绕过网页直接调 RPC 仍能为"只有占位收款
-- 账户"的国家创建订单。本迁移在数据库层补上这道闸门。
--
-- 原则：
--   * fn_has_usable_payment_account 是独立判定函数，逻辑与前端 isUsableAccount
--     保持一致（见函数注释）。判定"该国是否存在至少一条可用收款账户"。
--   * fn_create_order 用 create or replace 重定义，除新增一步检查外，其余逻辑
--     与 0008_orders_flow.sql 完全一致，security definer、search_path、grant/revoke
--     均保持不变（create or replace 不改变既有授权）。
--   * 客户下单与客服代客下单走同一道检查（都在 fn_create_order 内）。
-- 回退说明：drop function fn_has_usable_payment_account(text)；并把 fn_create_order
--   恢复为 0008 的版本（或重新执行 0008 的 fn_create_order 定义）。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 判定"该国是否存在至少一条可用收款账户"。
-- 需与 apps/web/lib/payments/accounts.ts 的 isUsableAccount 保持同步：
--   * account_name / account_no / details 各字符串值 / qr_image_url 中，任何一个
--     匹配 placeholder|todo|待填|示例|example|changeme|xxx（不区分大小写）即不可用；
--   * type = 'qr'：必须有非空且非占位的 qr_image_url；
--   * 其他类型（银行转账）：户名与账号都非空，且账号去掉空格和短横线后不是纯零。
--   另：账户须 is_active（与前端查询层 .eq("is_active", true) 一致）。
-- ---------------------------------------------------------------------
create or replace function public.fn_has_usable_payment_account(p_country text)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from payment_accounts pa
    where pa.country_code = p_country
      and pa.is_active
      -- 占位判定（不区分大小写）：与 isUsableAccount 的 PLACEHOLDER 正则一致
      and not (coalesce(pa.account_name, '') ~* 'placeholder|todo|待填|示例|example|changeme|xxx')
      and not (coalesce(pa.account_no, '') ~* 'placeholder|todo|待填|示例|example|changeme|xxx')
      and not (coalesce(pa.qr_image_url, '') ~* 'placeholder|todo|待填|示例|example|changeme|xxx')
      and not exists (
        select 1 from jsonb_each_text(coalesce(pa.details, '{}'::jsonb)) d
        where d.value ~* 'placeholder|todo|待填|示例|example|changeme|xxx'
      )
      -- 类型相关判定：与 isUsableAccount 的分支一致
      and case pa.type
            when 'qr' then coalesce(pa.qr_image_url, '') <> ''
            else coalesce(btrim(pa.account_name), '') <> ''
                 and coalesce(btrim(pa.account_no), '') <> ''
                 and not (regexp_replace(coalesce(pa.account_no, ''), '[\s-]', '', 'g') ~ '^0+$')
          end
  )
$$;

-- ---------------------------------------------------------------------
-- fn_create_order（6.2、9.2、E02）—— 与 0008 完全一致，仅在国家检查之后
-- 新增一步：该国家必须至少有一条可用收款账户，否则 raise 'country_no_payment_account'。
-- 价格取自 sku_prices；起订量与上架状态在此校验；汇率在此锁定；同时生成付款单。
-- 客户只能为自己下单；客服只能代客下单，且国家须在其负责范围内（客服主管不受限）。
-- ---------------------------------------------------------------------
create or replace function public.fn_create_order(
  p_cart jsonb,
  p_country text,
  p_plan payment_plan,
  p_consignee jsonb,
  p_customer_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  v_customer uuid;
  v_country countries%rowtype;
  v_fx numeric;
  v_total numeric := 0;
  v_item jsonb;
  v_qty numeric;
  v_sku_id uuid;
  v_moq numeric;
  v_active boolean;
  v_product_status text;
  v_price numeric;
  v_order_id uuid;
  v_order_no text;
  v_ratio numeric;
  v_deposit numeric;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;

  if v_role = 'customer' then
    if p_customer_id is not null then raise exception 'customer_id_not_allowed'; end if;
    v_customer := v_uid;
  elsif v_role in ('cs', 'cs_lead') then
    if p_customer_id is null then raise exception 'customer_id_required'; end if;
    if not exists (select 1 from profiles where id = p_customer_id and role = 'customer') then
      raise exception 'customer_not_found';
    end if;
    v_customer := p_customer_id;
  else
    raise exception 'forbidden_role';
  end if;

  select * into v_country from countries where code = p_country;
  if not found or not v_country.enabled then raise exception 'country_not_open'; end if;
  if v_role = 'cs' and not (p_country = any (fn_auth_agent_countries())) then
    raise exception 'country_not_allowed';
  end if;
  -- 新增（0013）：该国家必须至少有一条可用收款账户，判定与 accounts.ts 的 isUsableAccount 一致
  if not fn_has_usable_payment_account(p_country) then raise exception 'country_no_payment_account'; end if;

  if p_consignee is null or jsonb_typeof(p_consignee) <> 'object'
     or coalesce(trim(p_consignee->>'name'), '') = ''
     or coalesce(trim(p_consignee->>'phone'), '') = ''
     or coalesce(trim(p_consignee->>'address'), '') = '' then
    raise exception 'consignee_invalid';
  end if;

  if p_cart is null or jsonb_typeof(p_cart) <> 'array' or jsonb_array_length(p_cart) = 0 then
    raise exception 'cart_empty';
  end if;

  -- 第一遍：校验并计算总额（金额只在此计算，不接受前端传入的任何价格）
  for v_item in select * from jsonb_array_elements(p_cart) loop
    v_sku_id := (v_item->>'sku_id')::uuid;
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'qty_invalid'; end if;

    select s.moq, s.is_active, p.status, pr.sell_price_usd
      into v_moq, v_active, v_product_status, v_price
    from skus s
    join products p on p.id = s.product_id
    left join sku_prices pr on pr.sku_id = s.id
    where s.id = v_sku_id;
    if not found then raise exception 'sku_not_found'; end if;
    if not v_active or v_product_status <> 'published' then raise exception 'sku_not_available'; end if;
    if v_price is null then raise exception 'sku_price_missing'; end if;
    if v_qty < v_moq then raise exception 'moq_not_met'; end if;

    v_total := v_total + round(v_qty * v_price, 2);
  end loop;

  -- 汇率锁定（9.3 第 4 条）：本币 = 1 USD 对应的本币数量
  select rate into v_fx from fx_rates where quote = v_country.currency
    order by effective_at desc limit 1;
  if v_fx is null then raise exception 'fx_rate_missing'; end if;

  v_order_no := 'SO' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-'
             || lpad(nextval('order_no_seq')::text, 4, '0');

  insert into orders (order_no, customer_id, country_code, display_currency, fx_usd_to_local,
                      total_usd, plan, status, payment_state, source, created_by, consignee)
  values (v_order_no, v_customer, p_country, v_country.currency, v_fx,
          v_total, p_plan, 'pending_payment', 'unpaid',
          (case when v_role = 'customer' then 'web' else 'cs_assisted' end)::order_source,
          case when v_role = 'customer' then null else v_uid end,
          p_consignee)
  returning id into v_order_id;

  -- 第二遍：写入明细，快照单价
  for v_item in select * from jsonb_array_elements(p_cart) loop
    v_sku_id := (v_item->>'sku_id')::uuid;
    v_qty := (v_item->>'qty')::numeric;
    select sell_price_usd into v_price from sku_prices where sku_id = v_sku_id;
    insert into order_items (order_id, sku_id, qty, unit_price_usd, line_total_usd)
    values (v_order_id, v_sku_id, v_qty, v_price, round(v_qty * v_price, 2));
  end loop;

  -- 付款单（9.3 第 2 条）：全款一张 full；定金两张 deposit 与 balance；均为 pending
  if p_plan = 'full' then
    insert into payments (order_id, kind, amount_usd, amount_local, currency, reference_code, status)
    values (v_order_id, 'full', v_total, round(v_total * v_fx, 2), v_country.currency,
            'PAY-' || p_country || '-' || lpad(nextval('payment_ref_seq')::text, 6, '0'), 'pending');
  else
    v_ratio := case p_plan when 'deposit30' then 0.30 else 0.50 end;
    -- 定金四舍五入到 2 位，尾款为差额，保证两笔之和严格等于总额（6.2）
    v_deposit := round(v_total * v_ratio, 2);
    insert into payments (order_id, kind, amount_usd, amount_local, currency, reference_code, status) values
      (v_order_id, 'deposit', v_deposit, round(v_deposit * v_fx, 2), v_country.currency,
       'PAY-' || p_country || '-' || lpad(nextval('payment_ref_seq')::text, 6, '0'), 'pending'),
      (v_order_id, 'balance', v_total - v_deposit, round((v_total - v_deposit) * v_fx, 2), v_country.currency,
       'PAY-' || p_country || '-' || lpad(nextval('payment_ref_seq')::text, 6, '0'), 'pending');
  end if;

  return v_order_id;
end $$;

-- ---------------------------------------------------------------------
-- 权限：判定函数只供 fn_create_order（security definer）内部调用，不对客户端开放
-- （与 fn_dispatch_order 同一策略）。fn_create_order 的 grant/revoke 已在 0008 生效，
-- create or replace 不改变既有授权，此处无需重复。
-- ---------------------------------------------------------------------
revoke all on function fn_has_usable_payment_account(text) from public, anon, authenticated;
