-- =====================================================================
-- 130_audit_fixes.test.sql  审计修补（0025）
-- 覆盖：客户开了信用卡支付页又改成银行转账，最后在信用卡页付款 → 付款单按信用卡重算手续费并确认；
--       WhatsApp 验证码全站每小时 60 个号码上限；chat_conversations 有访客 IP 哈希列。
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(8);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000130-0000-0000-0000-000000000001', 'c130@t', '{"locale":"vi"}'),
  ('00000130-0000-0000-0000-000000000002', 'cs130@t', '{"locale":"vi"}');
update profiles set role = 'customer', country_code = 'VN' where id = '00000130-0000-0000-0000-000000000001';
update profiles set role = 'cs', agent_countries = '{VN}' where id = '00000130-0000-0000-0000-000000000002';

insert into payment_accounts (id, country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('00000130-0000-0000-0000-0000000000a1', 'VN', 'bank', '{"en":"XTransfer VN"}', 'Veluno Collection', '8801234567', 'USD', '{"provider":"xtransfer"}', true);

update payment_method_fees set fee_percent = 0.03, fee_fixed_usd = 0.30 where method = 'card';
update payment_gateways set enabled = true, methods = '{card}', charge_currency = 'USD' where provider = 'stripe';

create temp table t_ids (k text primary key, v uuid);
create or replace function pg_temp.remember(p_k text, p_v uuid) returns void
language sql security definer set search_path = pg_temp, public as $$
  insert into t_ids (k, v) values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create or replace function pg_temp.id(p_k text) returns uuid
language sql security definer set search_path = pg_temp, public as $$ select v from t_ids where k = p_k $$;
create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.as_user('00000130-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o1', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '全款订单下单成功');
reset role;
select pg_temp.as_user('00000130-0000-0000-0000-000000000002');
select lives_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000130-0000-0000-0000-0000000000a1')$$, '客服审核通过');
reset role;

create temp table t_pay as select id, amount_usd from payments where order_id = pg_temp.id('o1') and kind = 'full';
grant select on t_pay to authenticated;
select pg_temp.as_user('00000130-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('s1', (fn_payment_start((select id from t_pay), 'card', 'stripe')->>'session_id')::uuid)$$, '先开信用卡支付页');
select lives_ok($$select fn_payment_start((select id from t_pay), 'bank_transfer')$$, '又改成银行转账（手续费清零）');
reset role;

select is(fn_gateway_payment_succeeded(pg_temp.id('s1'), 'pi_old',
            (select amount from payment_gateway_sessions where id = pg_temp.id('s1')), 'USD')->>'ok', 'true',
          '在旧的信用卡页面付款仍然确认成功');
select is((select method || '/' || method_fee_usd::text || '/' || (actual_amount = amount_local)::text from payments where id = (select id from t_pay)),
          (select 'card/' || round(amount_usd * 0.03 + 0.30, 2)::text || '/true' from t_pay),
          '付款单按实际付款方式（信用卡）记手续费，实收 = 应收');

-- ---------- WhatsApp 全站上限 ----------
insert into whatsapp_otps (phone, code_hash, expires_at)
select '8490000' || lpad(g::text, 4, '0'), 'h', now() + interval '10 minutes' from generate_series(1, 60) g;
select is(fn_whatsapp_otp_issue('84911112222', 'h'), 'too_many', '一小时内已向 60 个号码发码：新号码暂停发送');

select has_column('public', 'chat_conversations', 'visitor_ip_hash', '对话记录访客 IP 哈希');

select * from finish();
rollback;
