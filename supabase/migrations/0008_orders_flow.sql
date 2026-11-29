-- =====================================================================
-- 0008_orders_flow.sql  下单、付款、财务审核、取消、拆单、超时（手册 6.2、8.1、8.2、9.2、9.3；T09–T11 核心）
-- 原则：金额只在数据库计算（第 6.2 节）；状态只经本文件函数变更（第 5 章第 4 条）；
--       函数内第一步校验调用者角色与当前状态，失败抛出明确错误码（第 9.2 节）。
-- 返回约定：
--   * 业务失败用 raise exception '<错误码>'（应用层 parseErrorCode 取出错误码）。
--   * 需要持久化留痕却又不是错误的结果（如重复凭证、需管理员二次确认）返回 jsonb {ok:false, code}，
--     因为 raise 会回滚本次写入（例如审计记录与差额说明）。
-- 回退说明：drop function 本文件全部函数；drop sequence order_no_seq, payment_ref_seq, sub_order_ref_seq。
-- =====================================================================

create sequence if not exists order_no_seq;
create sequence if not exists payment_ref_seq;
create sequence if not exists sub_order_ref_seq;

-- 读取 app_settings 中的数值（6.6）。值以 jsonb 存储，例如 '72'、'0.01'。
create or replace function public.fn_setting_numeric(p_key text) returns numeric
language sql stable security definer set search_path = public as $$
  select (value #>> '{}')::numeric from app_settings where key = p_key
$$;

-- ---------------------------------------------------------------------
-- fn_dispatch_order：订单生效后按工厂拆单（6.2、8.1 第 2 行、E18）
-- 只在 fn_review_payment 内部调用；不对任何客户端角色开放。
-- 幂等：已拆过（存在 sub_order_links）则不重复拆。
-- ---------------------------------------------------------------------
create or replace function public.fn_dispatch_order(p_order_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_factory uuid;
  v_warehouse uuid;
  v_sub uuid;
  v_lead int;
  v_count int := 0;
begin
  if exists (select 1 from sub_order_links where order_id = p_order_id) then
    return 0;
  end if;

  -- 仓库占位：取第一个仓库（TODO(question) Q9：按国家或品类分配仓库的规则待确认）
  select id into v_warehouse from warehouses order by code limit 1;
  if v_warehouse is null then
    raise exception 'warehouse_missing';
  end if;

  for v_factory in
    select distinct p.factory_id
    from order_items oi
    join skus s on s.id = oi.sku_id
    join products p on p.id = s.product_id
    where oi.order_id = p_order_id
  loop
    select coalesce(max(s.lead_time_days), 30) into v_lead
    from order_items oi
    join skus s on s.id = oi.sku_id
    join products p on p.id = s.product_id
    where oi.order_id = p_order_id and p.factory_id = v_factory;

    insert into sub_orders (ref_no, factory_id, warehouse_id, status, due_date)
    values (
      'FO' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' || lpad(nextval('sub_order_ref_seq')::text, 4, '0'),
      v_factory, v_warehouse, 'dispatched', current_date + v_lead
    )
    returning id into v_sub;

    -- 备货单明细：只含 SKU、数量与出厂价快照，不含客户信息与售价（第 6.2 节）
    insert into sub_order_items (sub_order_id, sku_id, qty, factory_price_cny)
    select v_sub, oi.sku_id, oi.qty, c.factory_price_cny
    from order_items oi
    join skus s on s.id = oi.sku_id
    join products p on p.id = s.product_id
    join sku_costs c on c.sku_id = oi.sku_id
    where oi.order_id = p_order_id and p.factory_id = v_factory;

    insert into sub_order_links (sub_order_id, order_id) values (v_sub, p_order_id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- fn_create_order（6.2、9.2、E02）
-- 价格取自 sku_prices；起订量与上架状态在此校验；汇率在此锁定；同时生成付款单（9.3 第 2 条）。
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
-- fn_submit_payment（8.1 第 1、4、6 行，9.2，9.3 第 3 条，E22、E23）
-- 更新而非新建付款单（E23）。返回 jsonb：成功 {ok:true}；重复凭证 {ok:false, code:'proof_duplicate'}。
-- ---------------------------------------------------------------------
create or replace function public.fn_submit_payment(
  p_payment_id uuid,
  p_account_id uuid,
  p_proof_url text,
  p_proof_hash text,
  p_paid_amount numeric,
  p_paid_at timestamptz,
  p_note text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  p payments%rowtype;
  o orders%rowtype;
  v_acc payment_accounts%rowtype;
  v_dup uuid;
  v_ok boolean;
  v_new_state payment_state;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if v_role not in ('customer', 'cs', 'cs_lead') then raise exception 'forbidden_role'; end if;

  select * into p from payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;
  select * into o from orders where id = p.order_id for update;

  if o.customer_id = v_uid and v_role = 'customer' then
    null;  -- 客户本人
  elsif v_role in ('cs', 'cs_lead') and o.created_by = v_uid then
    -- 客服只能代传自己代客创建的订单，且必须填备注（E22、9.6 第 10 条）
    if coalesce(trim(p_note), '') = '' then raise exception 'submit_note_required'; end if;
    if v_role = 'cs' and not (o.country_code = any (fn_auth_agent_countries())) then
      raise exception 'country_not_allowed';
    end if;
  else
    raise exception 'forbidden_role';
  end if;

  if o.status = 'cancelled' then raise exception 'order_cancelled'; end if;
  if p.status not in ('pending', 'rejected', 'partial') then raise exception 'payment_state_invalid'; end if;

  -- 8.1 前置状态：首付款单须 unpaid（或 partial 时 first_review）；尾款单须 first_confirmed（或 partial 时 balance_review）
  if p.kind in ('full', 'deposit') then
    v_ok := (p.status in ('pending', 'rejected') and o.payment_state = 'unpaid')
         or (p.status = 'partial' and o.payment_state = 'first_review');
  else
    v_ok := (p.status in ('pending', 'rejected') and o.payment_state = 'first_confirmed')
         or (p.status = 'partial' and o.payment_state = 'balance_review');
  end if;
  if not v_ok then raise exception 'payment_state_invalid'; end if;

  select * into v_acc from payment_accounts where id = p_account_id and is_active;
  if not found or v_acc.country_code <> o.country_code then raise exception 'account_invalid'; end if;

  if coalesce(p_proof_url, '') = '' or coalesce(p_proof_hash, '') = '' or length(p_proof_hash) < 16 then
    raise exception 'proof_required';
  end if;
  if p_paid_amount is not null and p_paid_amount <= 0 then raise exception 'paid_amount_invalid'; end if;

  -- 同一凭证只能用于一张付款单（9.3 第 3 条）：记录审计并返回，不抛错，以保留审计记录
  select id into v_dup from payments where proof_hash = p_proof_hash and id <> p.id limit 1;
  if v_dup is not null then
    insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
    values (v_uid, v_role, 'proof_duplicate', 'payments', p.id::text,
            jsonb_build_object('matched_payment_id', v_dup));
    return jsonb_build_object('ok', false, 'code', 'proof_duplicate');
  end if;

  update payments set
    status = 'submitted',
    account_id = p_account_id,
    account_snapshot = to_jsonb(v_acc),          -- 9.1：快照，之后账户变更不影响对账
    proof_url = p_proof_url,
    proof_hash = p_proof_hash,
    paid_amount = p_paid_amount,
    paid_at = coalesce(p_paid_at, now()),
    submitted_by = v_uid,
    submitted_at = now(),
    submit_note = p_note,
    reviewed_by = null,                          -- 清除上一轮审核痕迹，用于判断是否待管理员二次确认
    reviewed_at = null,
    reject_reason = null
  where id = p.id;

  if p.kind in ('full', 'deposit') then
    v_new_state := 'first_review';
    update orders set payment_state = v_new_state, status = 'payment_review' where id = o.id;
  else
    v_new_state := 'balance_review';
    update orders set payment_state = v_new_state where id = o.id;  -- 尾款不改变订单状态
  end if;

  return jsonb_build_object('ok', true, 'payment_id', p.id, 'payment_state', v_new_state);
end $$;

-- ---------------------------------------------------------------------
-- fn_review_payment（8.1 第 2、3、5、7、8 行，9.2，9.3 第 5 条，E21、E26、E32）
-- 财务：确认、驳回；差额超过 payment_variance_threshold 时须管理员二次确认。
-- 管理员：可直接确认或驳回；对超阈值的待确认付款，管理员 approve 即为二次确认。
-- 返回 jsonb：{ok:true, status, payment_state} 或 {ok:false, code:'needs_admin_approval'}。
-- ---------------------------------------------------------------------
create or replace function public.fn_review_payment(
  p_payment_id uuid,
  p_decision text,
  p_actual_amount numeric default null,
  p_bank_txn_ref text default null,
  p_fee_amount numeric default null,
  p_fx_note text default null,
  p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  p payments%rowtype;
  o orders%rowtype;
  v_threshold numeric;
  v_staged boolean;
  v_cum numeric;
  v_payable numeric;
  v_var numeric;
  v_over boolean;
  v_new_state payment_state;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if v_role not in ('finance', 'admin') then raise exception 'forbidden_role'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'decision_invalid'; end if;

  select * into p from payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;
  if p.status <> 'submitted' then raise exception 'payment_not_submitted'; end if;
  select * into o from orders where id = p.order_id for update;

  -- 已由财务暂存、等待管理员二次确认的付款，财务不得再操作
  v_staged := p.reviewed_by is not null;
  if v_staged and v_role = 'finance' then raise exception 'awaiting_admin_approval'; end if;

  v_threshold := fn_setting_numeric('payment_variance_threshold');
  v_payable := p.amount_local;

  if p_decision = 'reject' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'reject_reason_required'; end if;

    if p.actual_amount > 0 then
      -- 已确认过部分款项：退回 partial，订单状态不变（8.1 第 5 行）
      update payments set status = 'partial', reject_reason = p_reason,
                          reviewed_by = v_uid, reviewed_at = now()
      where id = p.id;
      return jsonb_build_object('ok', true, 'status', 'partial');
    end if;

    update payments set status = 'rejected', reject_reason = p_reason,
                        reviewed_by = v_uid, reviewed_at = now()
    where id = p.id;

    if p.kind = 'balance' then
      update orders set payment_state = 'first_confirmed' where id = o.id;   -- 8.1 第 8 行
      v_new_state := 'first_confirmed';
    else
      update orders set payment_state = 'unpaid', status = 'pending_payment' where id = o.id;  -- 8.1 第 5 行
      v_new_state := 'unpaid';
    end if;
    return jsonb_build_object('ok', true, 'status', 'rejected', 'payment_state', v_new_state);
  end if;

  -- ---- approve ----
  if v_staged then
    -- 管理员二次确认：可覆盖暂存金额；不传则沿用财务暂存的累计实收
    v_cum := coalesce(p_actual_amount, p.actual_amount);
  else
    if p_actual_amount is null or p_actual_amount < 0 then raise exception 'actual_amount_required'; end if;
    v_cum := p.actual_amount + p_actual_amount;   -- 累计实收（9.2、8.1 第 3 行）
  end if;
  if v_cum is null or v_cum <= 0 then raise exception 'actual_amount_required'; end if;

  v_var := abs(v_cum - v_payable) / nullif(v_payable, 0);
  v_over := v_var > v_threshold;

  if v_over and v_role = 'finance' then
    -- 财务先填好差额说明并暂存，付款单保持 submitted，等待管理员再次确认（9.3 第 5 条）
    update payments set actual_amount = v_cum,
                        fee_amount = coalesce(p_fee_amount, fee_amount),
                        fx_note = coalesce(p_fx_note, fx_note),
                        bank_txn_ref = coalesce(p_bank_txn_ref, bank_txn_ref),
                        reviewed_by = v_uid, reviewed_at = now()
    where id = p.id;
    return jsonb_build_object('ok', false, 'code', 'needs_admin_approval');
  end if;

  update payments set actual_amount = v_cum,
                      fee_amount = coalesce(p_fee_amount, fee_amount),
                      fx_note = coalesce(p_fx_note, fx_note),
                      bank_txn_ref = coalesce(p_bank_txn_ref, bank_txn_ref),
                      reviewed_by = v_uid, reviewed_at = now(),
                      second_reviewed_by = case when v_over then v_uid else second_reviewed_by end
  where id = p.id;

  if v_cum < v_payable then
    -- 少付：partial，订单状态不变，不生效（8.1 第 3 行）
    update payments set status = 'partial' where id = p.id;
    return jsonb_build_object('ok', true, 'status', 'partial');
  end if;

  update payments set status = 'approved' where id = p.id;

  if p.kind = 'full' then
    v_new_state := 'fully_paid';
  elsif p.kind = 'deposit' then
    v_new_state := 'first_confirmed';
  else
    v_new_state := 'fully_paid';
  end if;
  update orders set payment_state = v_new_state where id = o.id;

  if p.kind in ('full', 'deposit') then
    -- 首付确认：订单生效，自动拆单（8.1 第 2 行）
    update orders set status = 'confirmed' where id = o.id;
    perform fn_dispatch_order(o.id);
    update orders set status = 'in_fulfillment' where id = o.id;
  end if;

  return jsonb_build_object('ok', true, 'status', 'approved', 'payment_state', v_new_state);
end $$;

-- ---------------------------------------------------------------------
-- fn_cancel_order（8.1 第 9 行，E26，Q13）
-- 客户取消本人未付款订单；管理员取消未付款订单；已付款一律拒绝（退款流程待确认）。
-- ---------------------------------------------------------------------
create or replace function public.fn_cancel_order(p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  o orders%rowtype;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;

  if v_role = 'customer' and o.customer_id = v_uid then
    null;
  elsif v_role = 'admin' then
    null;
  else
    raise exception 'forbidden_role';
  end if;

  if o.status = 'cancelled' then raise exception 'order_already_cancelled'; end if;
  if o.payment_state <> 'unpaid' then raise exception 'refund_flow_required'; end if;  -- Q13 待确认

  update orders set status = 'cancelled',
                    cancel_reason = case when v_role = 'admin' then 'admin' else 'customer' end
  where id = o.id;
end $$;

-- ---------------------------------------------------------------------
-- fn_expire_unpaid_orders：首付款单超时未提交凭证则取消订单（9.3 第 6 条、E08、E24）
-- 只处理首付款单（deposit、full）；尾款单超时不取消，只提醒（Q11）。
-- 由定时任务以 service_role 调用（/api/cron/payment-reminders）。
-- ---------------------------------------------------------------------
create or replace function public.fn_expire_unpaid_orders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_hours numeric := fn_setting_numeric('payment_expire_hours');
  v_count int := 0;
  o_id uuid;
begin
  for o_id in
    select o.id
    from orders o
    where o.status = 'pending_payment'
      and o.payment_state = 'unpaid'
      and o.created_at < now() - make_interval(hours => v_hours::int)
      and exists (
        select 1 from payments p
        where p.order_id = o.id and p.kind in ('full', 'deposit') and p.status = 'pending'
      )
  loop
    update orders set status = 'cancelled', cancel_reason = 'payment_timeout' where id = o_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- 执行权限：客户端函数只对 authenticated 开放；内部函数与定时任务函数收回。
-- 注意：函数默认对 public 可执行，必须显式 revoke。
-- ---------------------------------------------------------------------
revoke all on function fn_setting_numeric(text) from public, anon, authenticated;
grant execute on function fn_setting_numeric(text) to authenticated;   -- 被策略与其他函数读取，仅返回配置值

revoke all on function fn_dispatch_order(uuid) from public, anon, authenticated;

revoke all on function fn_create_order(jsonb, text, payment_plan, jsonb, uuid) from public, anon;
grant execute on function fn_create_order(jsonb, text, payment_plan, jsonb, uuid) to authenticated;

revoke all on function fn_submit_payment(uuid, uuid, text, text, numeric, timestamptz, text) from public, anon;
grant execute on function fn_submit_payment(uuid, uuid, text, text, numeric, timestamptz, text) to authenticated;

revoke all on function fn_review_payment(uuid, text, numeric, text, numeric, text, text) from public, anon;
grant execute on function fn_review_payment(uuid, text, numeric, text, numeric, text, text) to authenticated;

revoke all on function fn_cancel_order(uuid) from public, anon;
grant execute on function fn_cancel_order(uuid) to authenticated;

revoke all on function fn_expire_unpaid_orders() from public, anon, authenticated;
grant execute on function fn_expire_unpaid_orders() to service_role;
