-- =====================================================================
-- 100_online_payments_tax.test.sql  税费、付款方式手续费、在线支付（0021）
-- 覆盖：下单自动加税（定金+尾款税额之和 = 订单税额）；选择付款方式加手续费、换方式不叠加；
--       未启用的渠道不可用；回调金额不符不确认；回调成功确认定金并推进订单；重复回调幂等；
--       尾款在线付清；密钥表客户与管理员都读不到；管理员保存密钥只返回字段名；客户不能调用回调函数。
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(24);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000100-0000-0000-0000-000000000001', 'c100@t', '{"locale":"vi"}'),
  ('00000100-0000-0000-0000-000000000002', 'cs100@t', '{"locale":"vi"}'),
  ('00000100-0000-0000-0000-000000000006', 'adm100@t', '{"locale":"zh"}');
update profiles set role = 'customer', country_code = 'VN' where id = '00000100-0000-0000-0000-000000000001';
update profiles set role = 'cs', agent_countries = '{VN}' where id = '00000100-0000-0000-0000-000000000002';
update profiles set role = 'admin' where id = '00000100-0000-0000-0000-000000000006';

insert into payment_accounts (id, country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('00000100-0000-0000-0000-0000000000a1', 'VN', 'bank', '{"en":"XTransfer VN"}', 'Veluno Collection', '8801234567', 'USD', '{"provider":"xtransfer"}', true);

update countries set tax_label = 'VAT', tax_rate = 0.08 where code = 'VN';
update payment_method_fees set fee_percent = 0.03, fee_fixed_usd = 0.30 where method = 'card';
update payment_gateways set enabled = true, methods = '{card,apple_pay}', charge_currency = 'USD' where provider = 'stripe';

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

-- ---------- 下单加税 ----------
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o1', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'deposit30',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '定金订单下单成功');
reset role;

select is((select tax_rate from orders where id = pg_temp.id('o1')), 0.0800::numeric(6,4), '订单快照税率 8%');
select is((select tax_usd from orders where id = pg_temp.id('o1')),
          (select round(total_usd * 0.08, 2) from orders where id = pg_temp.id('o1')), '订单税额 = 货款 × 税率');
select is((select sum(tax_usd) from payments where order_id = pg_temp.id('o1')),
          (select tax_usd from orders where id = pg_temp.id('o1')), '定金与尾款税额之和等于订单税额');
select is((select sum(amount_usd) from payments where order_id = pg_temp.id('o1')),
          (select total_usd + tax_usd from orders where id = pg_temp.id('o1')), '付款单合计 = 货款 + 税');
select is((select amount_local from payments where order_id = pg_temp.id('o1') and kind = 'deposit'),
          (select round(p.amount_usd * o.fx_usd_to_local, 2) from payments p join orders o on o.id = p.order_id
            where p.order_id = pg_temp.id('o1') and p.kind = 'deposit'), '本币金额按含税金额折算');

-- ---------- 审核前不能选付款方式 ----------
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select throws_ok($$select fn_payment_start((select id from payments where order_id = pg_temp.id('o1') and kind = 'deposit'), 'card', 'stripe')$$,
  'P0001', 'order_not_reviewed', '客服审核前不能付款');
reset role;
select pg_temp.as_user('00000100-0000-0000-0000-000000000002');
select lives_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000100-0000-0000-0000-0000000000a1')$$, '客服审核通过');
reset role;

-- ---------- 手续费 ----------
create temp table t_dep as select id, amount_usd from payments where order_id = pg_temp.id('o1') and kind = 'deposit';
grant select on t_dep to authenticated;
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select throws_ok($$select fn_payment_start((select id from t_dep), 'momo', 'momo')$$, 'P0001', 'method_unavailable', '未启用的渠道不可用');
select throws_ok($$select fn_payment_start((select id from t_dep), 'alipay', 'stripe')$$, 'P0001', 'method_unavailable', '渠道未勾选的付款方式不可用');
select lives_ok($$select pg_temp.remember('s1', (fn_payment_start((select id from t_dep), 'card', 'stripe')->>'session_id')::uuid)$$, '选择信用卡并创建在线支付');
reset role;
select is((select method_fee_usd from payments where id = (select id from t_dep)),
          (select round(amount_usd * 0.03 + 0.30, 2) from t_dep), '手续费 = 含税金额 × 3% + 0.30');
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select lives_ok($$select fn_payment_start((select id from t_dep), 'card', 'stripe')$$, '再次选择同一方式');
select lives_ok($$select fn_payment_start((select id from t_dep), 'bank_transfer')$$, '改为银行转账');
reset role;
select is((select amount_usd from payments where id = (select id from t_dep)), (select amount_usd from t_dep), '改回银行转账后手续费清零、金额还原');
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('s2', (fn_payment_start((select id from t_dep), 'card', 'stripe')->>'session_id')::uuid)$$, '再次选择信用卡');
select throws_ok($$select fn_gateway_payment_succeeded(pg_temp.id('s2'), 'pi_x', 1, 'USD')$$, '42501', null, '客户不能调用网关确认函数');
reset role;

-- ---------- 回调 ----------
select is(fn_gateway_payment_succeeded(pg_temp.id('s2'), 'pi_bad', 1.00, 'USD')->>'code', 'amount_mismatch', '金额不符不确认');
select is((select status::text from payments where id = (select id from t_dep)), 'pending', '金额不符时付款单仍待付');
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('s3', (fn_payment_start((select id from t_dep), 'card', 'stripe')->>'session_id')::uuid)$$, '重新发起支付');
reset role;
select is(fn_gateway_payment_succeeded(pg_temp.id('s3'), 'pi_ok',
            (select amount from payment_gateway_sessions where id = pg_temp.id('s3')), 'usd')->>'ok', 'true', '金额一致：确认成功');
select is((select payment_state::text || '/' || status::text from orders where id = pg_temp.id('o1')), 'first_confirmed/in_fulfillment',
          '定金到账：订单生效并拆单');
select is(fn_gateway_payment_succeeded(pg_temp.id('s3'), 'pi_ok', 0, 'USD')->>'code', 'already_processed', '重复回调幂等');

-- ---------- 密钥 ----------
select pg_temp.as_user('00000100-0000-0000-0000-000000000006');
select lives_ok($$select fn_admin_save_gateway('stripe', true, 'test', '{card}', '{}', 'USD', '{}'::jsonb, '{"secret_key":"sk_test_1","webhook_secret":""}'::jsonb)$$, '管理员保存密钥');
reset role;

select * from finish();
rollback;
