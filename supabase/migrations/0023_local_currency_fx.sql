-- =====================================================================
-- 0023_local_currency_fx.sql  客户按本国货币看价与付款、汇率每日自动更新、报价单锁定汇率
--
-- 后台价格仍以 USD 为标准；客户看到与支付的本币金额 = USD × 汇率（1 USD = 多少本币）。
--   1. fx_rates 增加 source（manual / 自动来源名），自动更新只写客户币种（VND、IDR、THB、MYR…），
--      CNY 仍由管理员手填：CNY 汇率决定 SKU 的 USD 售价，不能每天自动变。
--   2. 报价单生成时锁定币种与汇率（quotes.currency / fx_usd_to_local），客户在线查看时按锁定汇率显示本币。
--   3. 客户按报价下单后（fn_quote_accept），订单改用报价单锁定的汇率，只在尚未付款时调整，
--      付款单本币金额同步重算；订单国家与报价国家不同则不调整。
--   4. fn_fx_record_rates：定时任务写入每日汇率（只给 service_role），偏离上一条超过 15% 的拒收，防止数据源异常。
--   订单汇率在 fn_create_order 下单时已锁定（0008/0013），本迁移不改。
--
-- 回退：drop function fn_fx_record_rates(jsonb, text, numeric); drop function fn_public_fx_rates();
--       alter table quotes drop column currency, drop column fx_usd_to_local;
--       alter table fx_rates drop column source;
--       并重新执行 0019 中 fn_cs_create_quote、fn_quote_by_token、fn_quote_accept 的定义。
-- =====================================================================

alter table fx_rates add column if not exists source text not null default 'manual';

alter table quotes add column if not exists currency text;
alter table quotes add column if not exists fx_usd_to_local numeric(18,6);

-- 已有报价单：按国家币种补最新汇率（之后生成的报价单在生成时锁定）
update quotes q set currency = c.currency,
       fx_usd_to_local = (select rate from fx_rates f where f.quote = c.currency order by effective_at desc limit 1)
  from countries c
 where c.code = q.country_code and q.currency is null;

-- ---------------------------------------------------------------------
-- 生成报价（12.6）：在 0019 基础上锁定币种与汇率；没有该币种汇率时拒绝生成（与下单一致）
-- ---------------------------------------------------------------------
create or replace function public.fn_cs_create_quote(
  p_customer_id uuid,
  p_country text,
  p_items jsonb,
  p_valid_days int default 14,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  v_lead uuid;
  v_quote uuid;
  v_no text;
  v_item jsonb;
  v_sku uuid;
  v_qty numeric;
  v_price numeric;
  v_moq numeric;
  v_ok boolean;
  v_total numeric := 0;
  v_token text;
  v_currency text;
  v_fx numeric;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if v_role is null or v_role not in ('cs', 'cs_lead') then raise exception 'forbidden_role'; end if;
  select currency into v_currency from countries where code = p_country and enabled;
  if not found then raise exception 'country_not_open'; end if;
  if v_role = 'cs' and not (p_country = any (fn_auth_agent_countries())) then raise exception 'country_not_allowed'; end if;
  if p_customer_id is not null and not exists (select 1 from profiles where id = p_customer_id and role = 'customer') then
    raise exception 'customer_not_found';
  end if;
  if p_valid_days is null or p_valid_days < 1 or p_valid_days > 60 then raise exception 'invalid_input'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'cart_empty'; end if;

  if v_currency = 'USD' then
    v_fx := 1;
  else
    select rate into v_fx from fx_rates where quote = v_currency order by effective_at desc limit 1;
    if v_fx is null then raise exception 'fx_rate_missing'; end if;
  end if;

  insert into leads (customer_id, country_code, source_channel, assigned_to, status)
  values (p_customer_id, p_country, 'cs_quote', v_uid, 'quoted')
  returning id into v_lead;

  v_no := 'QT' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' || lpad(nextval('quote_no_seq')::text, 4, '0');
  insert into quotes (quote_no, customer_id, lead_id, created_by, valid_until, status, note, country_code, currency, fx_usd_to_local)
  values (v_no, p_customer_id, v_lead, v_uid, current_date + p_valid_days, 'sent',
          nullif(trim(coalesce(p_note, '')), ''), p_country, v_currency, v_fx)
  returning id, share_token into v_quote, v_token;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sku := (v_item->>'sku_id')::uuid;
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'qty_invalid'; end if;
    select pr.sell_price_usd, s.moq, (s.is_active and p.status = 'published')
      into v_price, v_moq, v_ok
    from skus s join products p on p.id = s.product_id left join sku_prices pr on pr.sku_id = s.id
    where s.id = v_sku;
    if not found then raise exception 'sku_not_found'; end if;
    if not v_ok then raise exception 'sku_not_available'; end if;
    if v_price is null then raise exception 'sku_price_missing'; end if;
    if v_qty < v_moq then raise exception 'moq_not_met'; end if;
    insert into quote_items (quote_id, sku_id, qty, unit_price_usd, line_total_usd)
    values (v_quote, v_sku, v_qty, v_price, round(v_qty * v_price, 2));
    v_total := v_total + round(v_qty * v_price, 2);
  end loop;

  update quotes set total_usd = v_total where id = v_quote;
  return jsonb_build_object('id', v_quote, 'quote_no', v_no, 'share_token', v_token, 'total_usd', v_total,
    'currency', v_currency, 'fx_usd_to_local', v_fx,
    'total_local', case when v_currency = 'USD' then v_total else round(v_total * v_fx, 2) end);
end $$;

-- 客户在线查看报价：增加锁定的币种与汇率（本币金额由页面按同一口径 round(USD × 汇率, 2) 计算）
create or replace function public.fn_quote_by_token(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  q quotes%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then return null; end if;
  select * into q from quotes where share_token = p_token;
  if not found then return null; end if;
  return jsonb_build_object(
    'quote_no', q.quote_no,
    'status', case when q.status = 'sent' and q.valid_until < current_date then 'expired' else q.status end,
    'valid_until', q.valid_until,
    'total_usd', q.total_usd,
    'country_code', q.country_code,
    'currency', q.currency,
    'fx_usd_to_local', q.fx_usd_to_local,
    'tax_label', (select tax_label from countries where code = q.country_code),
    'tax_rate', (select coalesce(tax_rate, 0) from countries where code = q.country_code),
    'note', q.note,
    'created_at', q.created_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'sku_id', i.sku_id, 'sku_code', s.sku_code, 'product_name', p.name, 'color', s.color,
        'unit', s.unit, 'image', s.images[1], 'qty', i.qty,
        'unit_price_usd', i.unit_price_usd, 'line_total_usd', i.line_total_usd) order by s.sku_code)
      from quote_items i join skus s on s.id = i.sku_id join products p on p.id = s.product_id
      where i.quote_id = q.id), '[]'::jsonb));
end $$;
grant execute on function fn_quote_by_token(text) to anon, authenticated;

-- 客户按报价下单后关联报价；订单未付款且国家、币种一致时改用报价单锁定的汇率
create or replace function public.fn_quote_accept(p_token text, p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  q quotes%rowtype;
  o orders%rowtype;
begin
  if auth_role() is null or auth_role() <> 'customer' then raise exception 'forbidden_role'; end if;
  select * into q from quotes where share_token = p_token for update;
  if not found then raise exception 'quote_not_found'; end if;
  if q.status <> 'sent' or q.valid_until < current_date then raise exception 'quote_not_open'; end if;
  if q.customer_id is not null and q.customer_id <> auth.uid() then raise exception 'quote_not_found'; end if;
  select * into o from orders where id = p_order_id and customer_id = auth.uid() and quote_id is null for update;
  if not found then raise exception 'order_not_found'; end if;
  update orders set quote_id = q.id where id = p_order_id;
  update quotes set status = 'accepted', customer_id = auth.uid() where id = q.id;
  update leads set status = 'pending_payment', customer_id = coalesce(customer_id, auth.uid()) where id = q.lead_id;

  if q.fx_usd_to_local is not null and q.fx_usd_to_local > 0
     and o.country_code = q.country_code and o.display_currency = q.currency
     and o.fx_usd_to_local is distinct from q.fx_usd_to_local
     and o.payment_state = 'unpaid'
     and not exists (select 1 from payments where order_id = o.id
                     and (status <> 'pending' or actual_amount <> 0 or proof_url is not null)) then
    update orders set fx_usd_to_local = q.fx_usd_to_local where id = o.id;
    update payments set amount_local = case when currency = 'USD' then amount_usd
                                            else round(amount_usd * q.fx_usd_to_local, 2) end
     where order_id = o.id;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 定时任务写入每日汇率（/api/cron/fx-rates，service_role 调用）
--   p_rates：{"VND": 26150.5, "THB": 32.4, ...}，1 USD = 多少本币
--   只接受已开放国家的币种（不含 USD、CNY）；距上一条不足 p_min_hours 小时的跳过；
--   与上一条相差超过 15% 的拒收并记审计日志（管理员可在后台手动录入）。
--   返回 {"inserted": [...], "skipped": [...], "rejected": [...]}
-- ---------------------------------------------------------------------
create or replace function public.fn_fx_record_rates(p_rates jsonb, p_source text, p_min_hours numeric default 20)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_cur text;
  v_rate numeric;
  v_prev fx_rates%rowtype;
  v_ins text[] := '{}';
  v_skip text[] := '{}';
  v_rej text[] := '{}';
begin
  if p_rates is null or jsonb_typeof(p_rates) <> 'object' then raise exception 'invalid_input'; end if;
  for v_cur in select distinct currency from countries where enabled and currency not in ('USD', 'CNY') loop
    if not (p_rates ? v_cur) or jsonb_typeof(p_rates->v_cur) <> 'number' then
      v_skip := v_skip || v_cur;
      continue;
    end if;
    v_rate := round((p_rates->>v_cur)::numeric, 6);
    if v_rate <= 0 then v_rej := v_rej || v_cur; continue; end if;
    select * into v_prev from fx_rates where quote = v_cur order by effective_at desc limit 1;
    if found and v_prev.effective_at > now() - make_interval(secs => p_min_hours * 3600) then
      v_skip := v_skip || v_cur;
      continue;
    end if;
    if found and abs(v_rate / v_prev.rate - 1) > 0.15 then
      v_rej := v_rej || v_cur;
      insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
      values (null, null, 'fx_rate_rejected', 'fx_rates', v_cur,
              jsonb_build_object('previous', v_prev.rate, 'fetched', v_rate, 'source', p_source));
      continue;
    end if;
    insert into fx_rates (quote, rate, source) values (v_cur, v_rate, coalesce(nullif(trim(p_source), ''), 'auto'));
    v_ins := v_ins || v_cur;
  end loop;
  return jsonb_build_object('inserted', to_jsonb(v_ins), 'skipped', to_jsonb(v_skip), 'rejected', to_jsonb(v_rej));
end $$;
revoke all on function fn_fx_record_rates(jsonb, text, numeric) from public, anon, authenticated;
grant execute on function fn_fx_record_rates(jsonb, text, numeric) to service_role;

-- ---------------------------------------------------------------------
-- 客户与客服可读的最新汇率（fx_rates 表本身只给 admin/finance 读；这里只给已开放国家的客户币种，不含 CNY）
-- 用于购物车、结算、报价页显示“约合本币”的参考金额；实际应付以下单时锁定的汇率为准
-- ---------------------------------------------------------------------
create or replace function public.fn_public_fx_rates()
returns table (country_code text, currency text, rate numeric, effective_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.code, c.currency,
         case when c.currency = 'USD' then 1::numeric else f.rate end,
         case when c.currency = 'USD' then now() else f.effective_at end
    from countries c
    left join lateral (select rate, effective_at from fx_rates x where x.quote = c.currency
                        order by x.effective_at desc limit 1) f on true
   where c.enabled and c.currency <> 'CNY'
   order by c.sort, c.code
$$;
revoke all on function fn_public_fx_rates() from public;
grant execute on function fn_public_fx_rates() to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- Antom 默认改为按客户本币扣款（客户看到的本币金额 = 实际扣款金额），Antom 以 USD 结算给商户。
-- 只改尚未启用、仍是默认 USD 的配置；管理员已经启用或改过的不动，后台“在线支付”页仍可切换。
-- ---------------------------------------------------------------------
update payment_gateways set charge_currency = 'local'
 where provider = 'antom' and not enabled and charge_currency = 'USD';
