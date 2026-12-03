-- =====================================================================
-- 0021_online_payments_tax.sql  在线支付、税费、渠道手续费（2026-12-03 负责人新增需求）
--
--   1. 税费：按国家税率（countries.tax_label / tax_rate，后台可改）在下单时自动加税。
--      订单快照 orders.tax_label / tax_rate / tax_usd；每张付款单（定金、尾款、全款）都含税，
--      payments.tax_usd 记录其中税额；定金与尾款的税额之和严格等于订单税额。
--      实现方式：orders / payments 的 before insert 触发器，不改动 fn_create_order 本体。
--      只影响本迁移之后新建的订单；已有订单金额不变。
--   2. 付款方式手续费：payment_method_fees（每种付款方式的百分比 + 固定金额 USD，后台可改）。
--      客户在付款页选择付款方式时，fn_payment_start 把手续费加到该付款单：
--      payments.method / method_fee_usd，amount_usd 与 amount_local 同步调整（换方式时先扣回旧手续费）。
--   3. 在线支付渠道：payment_gateways（启用、测试/正式、负责哪些付款方式、适用国家、收款币种），
--      密钥单独放 payment_gateway_secrets（无任何 RLS 策略，只有 service_role 能读），
--      管理员通过 fn_admin_save_gateway 写入（不回显密钥，只返回“已填写”的字段名）。
--   4. 在线支付记录 payment_gateway_sessions；网关回调验签后由服务端（service_role）调用
--      fn_gateway_payment_succeeded：金额与币种一致才把付款单确认，订单状态推进与 fn_review_payment 一致
--      （首付确认 → 订单生效并拆单）。金额不符只记录 mismatch，交财务人工处理。
--      在线支付由网关签名回调确认，不经过财务人工核实；银行转账（XTransfer）流程不变。
--
-- 回退：drop function fn_gateway_payment_succeeded, fn_payment_start, fn_admin_save_gateway,
--       fn_admin_gateway_secret_keys, fn_orders_apply_tax, fn_payments_apply_tax;
--       drop trigger trg_orders_apply_tax on orders; drop trigger trg_payments_apply_tax on payments;
--       drop table payment_gateway_sessions, payment_gateway_secrets, payment_gateways, payment_method_fees;
--       alter table orders drop column tax_label, tax_rate, tax_usd;
--       alter table payments drop column tax_usd, method, method_fee_usd;
--       update countries set tax_label = null, tax_rate = null, tax_note = null; alter table countries drop column tax_note;
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 税费
-- ---------------------------------------------------------------------
alter table countries add column if not exists tax_note text;

alter table orders
  add column if not exists tax_label text,
  add column if not exists tax_rate numeric(6,4) not null default 0,
  add column if not exists tax_usd numeric(14,2) not null default 0;

alter table payments
  add column if not exists tax_usd numeric(14,2) not null default 0,
  add column if not exists method text,
  add column if not exists method_fee_usd numeric(14,2) not null default 0;

-- 默认税率（2026-12 公开资料，须会计确认；B2B、出口、进口代缴等情况税率可能不同）
--   VN 增值税：标准 10%，2026 年底前多数货物减按 8%
--   ID 增值税 PPN：名义 12%，普通货物按 11/12 税基计算，实际 11%
--   TH 增值税 7%；MY 销售税（SST）货物一般 10%（部分 5%）
update countries set tax_label = 'VAT', tax_rate = 0.08,
  tax_note = '越南增值税标准 10%，2026-12-31 前多数货物减按 8%。请会计确认。'
  where code = 'VN' and tax_rate is null;
update countries set tax_label = 'PPN', tax_rate = 0.11,
  tax_note = '印尼增值税名义 12%，普通货物税基 11/12，实际 11%。请会计确认。'
  where code = 'ID' and tax_rate is null;
update countries set tax_label = 'VAT', tax_rate = 0.07,
  tax_note = '泰国增值税 7%。请会计确认。'
  where code = 'TH' and tax_rate is null;
update countries set tax_label = 'SST', tax_rate = 0.10,
  tax_note = '马来西亚销售税：货物一般 10%，部分 5%。请会计确认。'
  where code = 'MY' and tax_rate is null;

-- 订单：下单时按国家税率快照税额（total_usd 仍为货款，不含税）
create or replace function public.fn_orders_apply_tax() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_label text;
  v_rate numeric;
begin
  select tax_label, coalesce(tax_rate, 0) into v_label, v_rate from countries where code = new.country_code;
  if coalesce(v_rate, 0) < 0 or coalesce(v_rate, 0) >= 1 then v_rate := 0; end if;
  new.tax_rate := coalesce(v_rate, 0);
  new.tax_label := case when coalesce(v_rate, 0) > 0 then coalesce(v_label, 'Tax') else null end;
  new.tax_usd := round(new.total_usd * new.tax_rate, 2);
  return new;
end $$;
revoke all on function fn_orders_apply_tax() from public, anon, authenticated;
drop trigger if exists trg_orders_apply_tax on orders;
create trigger trg_orders_apply_tax before insert on orders
  for each row execute function fn_orders_apply_tax();

-- 付款单：新建时把税加进应付金额。
--   full：订单全部税额；deposit：定金 × 税率；balance：订单税额 − 定金税额（两笔之和严格等于订单税额）
create or replace function public.fn_payments_apply_tax() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o orders%rowtype;
  v_tax numeric;
begin
  if new.tax_usd <> 0 then return new; end if;
  select * into o from orders where id = new.order_id;
  if not found or o.tax_rate = 0 or o.tax_usd = 0 then return new; end if;
  if new.kind = 'full' then
    v_tax := o.tax_usd;
  elsif new.kind = 'deposit' then
    v_tax := round(new.amount_usd * o.tax_rate, 2);
  else
    v_tax := o.tax_usd - round((o.total_usd - new.amount_usd) * o.tax_rate, 2);
  end if;
  new.tax_usd := v_tax;
  new.amount_usd := new.amount_usd + v_tax;
  new.amount_local := round(new.amount_usd * o.fx_usd_to_local, 2);
  return new;
end $$;
revoke all on function fn_payments_apply_tax() from public, anon, authenticated;
drop trigger if exists trg_payments_apply_tax on payments;
create trigger trg_payments_apply_tax before insert on payments
  for each row execute function fn_payments_apply_tax();

-- ---------------------------------------------------------------------
-- 2) 付款方式手续费
-- ---------------------------------------------------------------------
create table if not exists payment_method_fees (
  method text primary key,
  fee_percent numeric(6,4) not null default 0 check (fee_percent >= 0 and fee_percent < 0.2),
  fee_fixed_usd numeric(10,2) not null default 0 check (fee_fixed_usd >= 0),
  note text,
  sort int not null default 0,
  updated_at timestamptz not null default now()
);
alter table payment_method_fees enable row level security;
create policy payment_method_fees_read on payment_method_fees for select using (auth.uid() is not null);
create policy payment_method_fees_admin on payment_method_fees for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
revoke all on payment_method_fees from anon;
grant select, insert, update, delete on payment_method_fees to authenticated;
create trigger audit_payment_method_fees after insert or update or delete on payment_method_fees
  for each row execute function fn_audit();

-- 默认手续费为 0，由管理员按与渠道签约的费率填写
insert into payment_method_fees (method, sort) values
  ('bank_transfer', 1), ('card', 2), ('apple_pay', 3), ('google_pay', 4), ('alipay', 5), ('wechat_pay', 6),
  ('gopay', 7), ('ovo', 8), ('dana', 9), ('shopeepay', 10), ('qris', 11), ('grabpay', 12),
  ('momo', 13), ('zalopay', 14)
on conflict (method) do nothing;

-- ---------------------------------------------------------------------
-- 3) 在线支付渠道配置
-- ---------------------------------------------------------------------
create table if not exists payment_gateways (
  provider text primary key check (provider in ('stripe', 'xendit', 'momo', 'zalopay', 'antom')),
  enabled boolean not null default false,
  mode text not null default 'test' check (mode in ('test', 'live')),
  methods text[] not null default '{}',           -- 由该渠道负责的付款方式
  countries text[] not null default '{}',         -- 适用国家，空 = 全部
  charge_currency text not null default 'local' check (charge_currency in ('local', 'USD')),
  public_config jsonb not null default '{}'::jsonb, -- 非机密配置（商户号、应用编号、平台公钥等）
  sort int not null default 0,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);
alter table payment_gateways enable row level security;
create policy payment_gateways_admin_read on payment_gateways for select using (auth_role() = 'admin');
revoke all on payment_gateways from anon, authenticated;
grant select on payment_gateways to authenticated;
create trigger audit_payment_gateways after insert or update or delete on payment_gateways
  for each row execute function fn_audit();

-- 密钥：没有任何策略，也不授予 authenticated，只有 service_role（服务端）能读
create table if not exists payment_gateway_secrets (
  provider text primary key references payment_gateways(provider) on delete cascade,
  secrets jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table payment_gateway_secrets enable row level security;
revoke all on payment_gateway_secrets from public, anon, authenticated;

insert into payment_gateways (provider, methods, charge_currency, sort) values
  ('stripe',  '{card,apple_pay,google_pay,alipay,wechat_pay}', 'USD', 1),
  ('xendit',  '{gopay,ovo,dana,shopeepay,qris}', 'local', 2),
  ('momo',    '{momo}', 'local', 3),
  ('zalopay', '{zalopay}', 'local', 4),
  ('antom',   '{}', 'USD', 5)
on conflict (provider) do nothing;
insert into payment_gateway_secrets (provider) select provider from payment_gateways on conflict do nothing;

-- 管理员保存渠道配置。p_secrets 中空字符串的键不覆盖原值；p_clear 中列出的键被清除。
create or replace function public.fn_admin_save_gateway(
  p_provider text,
  p_enabled boolean,
  p_mode text,
  p_methods text[],
  p_countries text[],
  p_charge_currency text,
  p_public jsonb,
  p_secrets jsonb default '{}'::jsonb,
  p_clear text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_new jsonb;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if auth_role() is distinct from 'admin' then raise exception 'forbidden_role'; end if;
  if not exists (select 1 from payment_gateways where provider = p_provider) then raise exception 'provider_invalid'; end if;
  if p_mode not in ('test', 'live') then raise exception 'mode_invalid'; end if;
  if p_charge_currency not in ('local', 'USD') then raise exception 'currency_invalid'; end if;
  if exists (select 1 from unnest(coalesce(p_methods, '{}')) m where m not in (select method from payment_method_fees)) then
    raise exception 'method_invalid';
  end if;

  update payment_gateways set enabled = p_enabled, mode = p_mode, methods = coalesce(p_methods, '{}'),
    countries = coalesce(p_countries, '{}'), charge_currency = p_charge_currency,
    public_config = coalesce(p_public, '{}'::jsonb), updated_by = v_uid, updated_at = now()
  where provider = p_provider;

  select jsonb_object_agg(key, value) into v_new
    from jsonb_each(coalesce(p_secrets, '{}'::jsonb))
    where jsonb_typeof(value) = 'string' and btrim(value #>> '{}') <> '';

  insert into payment_gateway_secrets (provider) values (p_provider) on conflict do nothing;
  update payment_gateway_secrets
     set secrets = (secrets - coalesce(p_clear, '{}')) || coalesce(v_new, '{}'::jsonb), updated_at = now()
   where provider = p_provider;

  -- 审计只记录改了哪些密钥字段，不记录值
  insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
  values (v_uid, 'admin', 'gateway_secrets_updated', 'payment_gateway_secrets', p_provider,
          jsonb_build_object('set', (select coalesce(jsonb_agg(k), '[]'::jsonb) from jsonb_object_keys(coalesce(v_new, '{}'::jsonb)) k),
                             'cleared', to_jsonb(coalesce(p_clear, '{}'))));

  return jsonb_build_object('ok', true);
end $$;
revoke all on function fn_admin_save_gateway(text, boolean, text, text[], text[], text, jsonb, jsonb, text[]) from public, anon;
grant execute on function fn_admin_save_gateway(text, boolean, text, text[], text[], text, jsonb, jsonb, text[]) to authenticated;

-- 管理员查看每个渠道已经填写了哪些密钥字段（只返回字段名）
create or replace function public.fn_admin_gateway_secret_keys()
returns table (provider text, keys text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if auth_role() is distinct from 'admin' then raise exception 'forbidden_role'; end if;
  return query
    select s.provider, coalesce(array(select jsonb_object_keys(s.secrets) order by 1), '{}')
    from payment_gateway_secrets s;
end $$;
revoke all on function fn_admin_gateway_secret_keys() from public, anon;
grant execute on function fn_admin_gateway_secret_keys() to authenticated;

-- ---------------------------------------------------------------------
-- 4) 在线支付记录
-- ---------------------------------------------------------------------
create table if not exists payment_gateway_sessions (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references payments(id),
  provider text not null references payment_gateways(provider),
  method text not null,
  amount numeric(18,2) not null,          -- 向网关请求的金额（网关币种）
  currency text not null,
  external_id text,                       -- 网关侧会话/订单号
  checkout_url text,
  status text not null default 'created' check (status in ('created', 'succeeded', 'failed', 'expired', 'mismatch', 'late')),
  provider_ref text,                      -- 网关交易号
  result jsonb,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index if not exists pgs_payment_idx on payment_gateway_sessions (payment_id, created_at desc);
create unique index if not exists pgs_external_uk on payment_gateway_sessions (provider, external_id) where external_id is not null;
alter table payment_gateway_sessions enable row level security;
create policy pgs_read on payment_gateway_sessions for select using (
  auth_role() in ('admin', 'finance')
  or exists (select 1 from payments p where p.id = payment_id and fn_order_visible(p.order_id)));
revoke all on payment_gateway_sessions from anon, authenticated;
grant select on payment_gateway_sessions to authenticated;

-- 客户（或代客下单的客服）选择付款方式：加上手续费；在线方式同时开一条支付记录。
-- 返回 {payment_id, method, amount_usd, amount_local, currency, fee_usd, session_id?, charge_amount?, charge_currency?}
create or replace function public.fn_payment_start(
  p_payment_id uuid,
  p_method text,
  p_provider text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  p payments%rowtype;
  o orders%rowtype;
  f payment_method_fees%rowtype;
  g payment_gateways%rowtype;
  v_ok boolean;
  v_base numeric;
  v_fee numeric;
  v_due numeric;
  v_amount numeric;
  v_currency text;
  v_session uuid;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  select * into p from payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;
  select * into o from orders where id = p.order_id for update;

  if v_role = 'customer' and o.customer_id = v_uid then
    null;
  elsif v_role in ('cs', 'cs_lead') and o.created_by = v_uid then
    if v_role = 'cs' and not (o.country_code = any (fn_auth_agent_countries())) then raise exception 'country_not_allowed'; end if;
  else
    raise exception 'forbidden_role';
  end if;

  if o.status = 'cancelled' then raise exception 'order_cancelled'; end if;
  if o.cs_review is distinct from 'approved' then raise exception 'order_not_reviewed'; end if;
  if p.status not in ('pending', 'rejected', 'partial') then raise exception 'payment_state_invalid'; end if;
  if p.kind in ('full', 'deposit') then
    v_ok := o.payment_state in ('unpaid', 'first_review');
  else
    v_ok := o.payment_state in ('first_confirmed', 'balance_review');
  end if;
  if not v_ok then raise exception 'payment_state_invalid'; end if;

  select * into f from payment_method_fees where method = p_method;
  if not found then raise exception 'method_invalid'; end if;

  if p_method <> 'bank_transfer' then
    select * into g from payment_gateways where provider = p_provider;
    if not found or not g.enabled or not (p_method = any (g.methods))
       or (cardinality(g.countries) > 0 and not (o.country_code = any (g.countries))) then
      raise exception 'method_unavailable';
    end if;
  end if;

  -- 已部分到账的付款单不能换付款方式（手续费已按原方式计算）
  if p.actual_amount > 0 and p.method is distinct from p_method then raise exception 'method_locked'; end if;

  if p.actual_amount = 0 then
    v_base := p.amount_usd - p.method_fee_usd;
    v_fee := round(v_base * f.fee_percent + f.fee_fixed_usd, 2);
    update payments set method = p_method, method_fee_usd = v_fee,
      amount_usd = v_base + v_fee, amount_local = round((v_base + v_fee) * o.fx_usd_to_local, 2)
    where id = p.id
    returning * into p;
  end if;

  if p_method = 'bank_transfer' then
    return jsonb_build_object('payment_id', p.id, 'method', p.method, 'amount_usd', p.amount_usd,
      'amount_local', p.amount_local, 'currency', p.currency, 'fee_usd', p.method_fee_usd);
  end if;

  -- 应收（扣除已到账部分）
  v_due := p.amount_local - p.actual_amount;
  if g.charge_currency = 'USD' or p.currency = 'USD' then
    v_currency := 'USD';
    v_amount := case when p.currency = 'USD' then v_due else round(v_due / o.fx_usd_to_local, 2) end;
  else
    v_currency := p.currency;
    v_amount := v_due;
  end if;
  -- 越南盾、印尼盾在钱包/网关里只收整数
  if v_currency in ('VND', 'IDR') then v_amount := round(v_amount, 0); end if;
  if v_amount <= 0 then raise exception 'payment_state_invalid'; end if;

  insert into payment_gateway_sessions (payment_id, provider, method, amount, currency, created_by)
  values (p.id, g.provider, p_method, v_amount, v_currency, v_uid)
  returning id into v_session;

  return jsonb_build_object('payment_id', p.id, 'method', p.method, 'amount_usd', p.amount_usd,
    'amount_local', p.amount_local, 'currency', p.currency, 'fee_usd', p.method_fee_usd,
    'session_id', v_session, 'charge_amount', v_amount, 'charge_currency', v_currency,
    'order_no', o.order_no, 'reference_code', p.reference_code, 'kind', p.kind);
end $$;
revoke all on function fn_payment_start(uuid, text, text) from public, anon;
grant execute on function fn_payment_start(uuid, text, text) to authenticated;

-- 网关回调确认（只给 service_role）：幂等；金额与币种必须一致
create or replace function public.fn_gateway_payment_succeeded(
  p_session_id uuid,
  p_provider_ref text,
  p_amount numeric,
  p_currency text,
  p_result jsonb default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  s payment_gateway_sessions%rowtype;
  p payments%rowtype;
  o orders%rowtype;
  v_ok boolean;
  v_new_state payment_state;
  v_snap jsonb;
begin
  select * into s from payment_gateway_sessions where id = p_session_id for update;
  if not found then raise exception 'session_not_found'; end if;
  if s.status = 'succeeded' then return jsonb_build_object('ok', true, 'code', 'already_processed'); end if;

  if upper(coalesce(p_currency, '')) <> upper(s.currency) or p_amount is null or abs(p_amount - s.amount) > 0.01 then
    update payment_gateway_sessions set status = 'mismatch', provider_ref = p_provider_ref, completed_at = now(),
      result = jsonb_build_object('amount', p_amount, 'currency', p_currency) || coalesce(p_result, '{}'::jsonb)
    where id = s.id;
    insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
    values (null, null, 'gateway_amount_mismatch', 'payment_gateway_sessions', s.id::text,
            jsonb_build_object('expected', s.amount, 'expected_currency', s.currency, 'paid', p_amount, 'paid_currency', p_currency, 'ref', p_provider_ref));
    return jsonb_build_object('ok', false, 'code', 'amount_mismatch');
  end if;

  select * into p from payments where id = s.payment_id for update;
  select * into o from orders where id = p.order_id for update;

  if p.kind in ('full', 'deposit') then
    v_ok := o.payment_state in ('unpaid', 'first_review');
  else
    v_ok := o.payment_state in ('first_confirmed', 'balance_review');
  end if;
  if o.status = 'cancelled' or p.status not in ('pending', 'rejected', 'partial', 'submitted') or not v_ok then
    -- 已取消或已用其他方式付清：钱已收到，记录下来交财务退款或冲抵
    update payment_gateway_sessions set status = 'late', provider_ref = p_provider_ref, completed_at = now(), result = p_result
    where id = s.id;
    insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
    values (null, null, 'gateway_paid_needs_refund', 'payment_gateway_sessions', s.id::text,
            jsonb_build_object('order_no', o.order_no, 'amount', p_amount, 'currency', p_currency, 'ref', p_provider_ref));
    return jsonb_build_object('ok', false, 'code', 'needs_refund');
  end if;

  update payment_gateway_sessions set status = 'succeeded', provider_ref = p_provider_ref, completed_at = now(), result = p_result
  where id = s.id;

  v_snap := jsonb_build_object('provider', s.provider, 'method', s.method, 'session_id', s.id,
                               'amount', s.amount, 'currency', s.currency, 'ref', p_provider_ref);

  -- 与人工流程相同的两步：先“已提交”，再“已确认”（触发同样的通知与客服审核校验）
  if p.status <> 'submitted' then
    update payments set status = 'submitted', account_id = null, account_snapshot = v_snap,
      paid_amount = p.amount_local - p.actual_amount, paid_at = now(),
      submitted_by = s.created_by, submitted_at = now(), submit_note = 'online:' || s.provider || ':' || s.method,
      reviewed_by = null, reviewed_at = null, reject_reason = null
    where id = p.id;
  end if;
  update payments set status = 'approved', actual_amount = p.amount_local, bank_txn_ref = p_provider_ref,
    method = s.method, reviewed_at = now(),
    account_snapshot = case when p.status = 'submitted' then coalesce(account_snapshot, '{}'::jsonb) || jsonb_build_object('online', v_snap) else account_snapshot end
  where id = p.id;

  if p.kind = 'deposit' then v_new_state := 'first_confirmed'; else v_new_state := 'fully_paid'; end if;
  update orders set payment_state = v_new_state where id = o.id;
  if p.kind in ('full', 'deposit') then
    update orders set status = 'confirmed' where id = o.id;
    perform fn_dispatch_order(o.id);
    update orders set status = 'in_fulfillment' where id = o.id;
  end if;

  return jsonb_build_object('ok', true, 'payment_state', v_new_state);
end $$;
revoke all on function fn_gateway_payment_succeeded(uuid, text, numeric, text, jsonb) from public, anon, authenticated;
grant execute on function fn_gateway_payment_succeeded(uuid, text, numeric, text, jsonb) to service_role;
