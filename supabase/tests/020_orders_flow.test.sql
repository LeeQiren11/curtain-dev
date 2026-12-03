-- =====================================================================
-- 020_orders_flow.test.sql  下单、付款、财务审核、取消、拆单、超时（手册 8.1、9.3、9.6、16.2 全款/定金/财务驳回/少付/重复凭证/付款超时）
-- 运行：supabase test db（或 supabase/scripts/verify-local.sh）
-- =====================================================================
begin;
-- 0016 起首付凭证须在客服审核通过后才能提交（fn_payments_require_cs_review）。
-- 本文件验证的是审核之后的付款/履约规则，这里让本事务内新建订单默认视为已审核；
-- 审核闸门本身由 070_cs_review.test.sql 覆盖。事务结束回滚，不影响其他文件。
alter table orders alter column cs_review set default 'approved';
set local search_path to extensions, public;

select plan(91);

-- ---------- 夹具 ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('0000000a-0000-0000-0000-000000000001', 'ca@t', '{"locale":"vi"}'),
  ('0000000a-0000-0000-0000-000000000003', 'f1@t', '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000005', 'w@t',  '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000006', 'fi@t', '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000007', 'csv@t','{"locale":"vi"}'),
  ('0000000a-0000-0000-0000-00000000000a', 'ad@t', '{"locale":"zh"}');

update profiles set role = 'customer', country_code = 'VN' where id = '0000000a-0000-0000-0000-000000000001';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '0000000a-0000-0000-0000-000000000003';
update profiles set role = 'warehouse' where id = '0000000a-0000-0000-0000-000000000005';
update profiles set role = 'finance' where id = '0000000a-0000-0000-0000-000000000006';
update profiles set role = 'cs', agent_countries = '{VN}', agent_languages = '{vi}' where id = '0000000a-0000-0000-0000-000000000007';
update profiles set role = 'admin' where id = '0000000a-0000-0000-0000-00000000000a';

-- 收款账户闸门（0013）：种子里的 VN 账户是占位，下单会被 country_no_payment_account 拒。
-- 夹具插入一条合格银行账户，让下单流程走到各自预期的检查点（moq / 上架 / 收货信息等）。
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('VN', 'bank', '{"en":"Fixture bank","vi":"Fixture bank","zh":"测试银行"}', 'Veluno Test Account', '1900123456789', 'VND', '{"bank":"TestBank"}', true);

-- 测试用的 ID 暂存表与辅助函数（以所有者身份写入，供各角色会话使用）
create temp table t_ids (k text primary key, v uuid);
create or replace function pg_temp.remember(p_k text, p_v uuid) returns void
language sql security definer set search_path = pg_temp, public as $$
  insert into t_ids (k, v) values (p_k, p_v) on conflict (k) do update set v = excluded.v
$$;
create or replace function pg_temp.id(p_k text) returns uuid
language sql security definer set search_path = pg_temp, public as $$
  select v from t_ids where k = p_k
$$;
create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;
create or replace function pg_temp.as_anon() returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
end $$;

-- 模拟 /api/upload：在 payment-proofs 桶登记对象，路径为 <当前提交人 uid>/<YYYY-MM>/<哈希>.jpg（0010 R8）
create or replace function pg_temp.proof(p_hash text) returns text
language plpgsql security definer set search_path = pg_temp, public as $$
declare v_name text := current_setting('request.jwt.claim.sub', true) || '/' || to_char(now(), 'YYYY-MM') || '/' || p_hash || '.jpg';
begin
  insert into storage.objects (bucket_id, name) values ('payment-proofs', v_name) on conflict do nothing;
  return v_name;
end $$;

-- 价格参照（以所有者身份读取）
create or replace function pg_temp.price(p_sku uuid) returns numeric
language sql security definer set search_path = pg_temp, public as $$
  select sell_price_usd from sku_prices where sku_id = p_sku
$$;

-- =====================================================================
-- 一、下单（9.2 fn_create_order、6.2）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o1', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户A：全款下单成功');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":10}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)$$, 'P0001', 'moq_not_met', '起订量不足被拒绝');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'TH', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)$$, 'P0001', 'country_not_open', '未开放国家被拒绝');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0002","qty":100}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)$$, 'P0001', 'sku_not_available', '未上架产品不可下单');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A"}'::jsonb)$$, 'P0001', 'consignee_invalid', '收货信息不完整被拒绝');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb, '0000000a-0000-0000-0000-000000000001')$$,
  'P0001', 'customer_id_not_allowed', '客户不能指定代客 customer_id');
reset role;

select is(
  (select total_usd from orders where id = pg_temp.id('o1')),
  round(50 * pg_temp.price('00000000-0000-0000-0000-0000000c0001'), 2),
  '总额由数据库按 sku_prices 计算');
select is((select count(*)::int from payments where order_id = pg_temp.id('o1')), 1, '全款订单生成一张付款单');
select is(
  (select amount_usd from payments where order_id = pg_temp.id('o1')),
  (select total_usd from orders where id = pg_temp.id('o1')),
  '全款付款单金额等于订单总额');
select is((select display_currency from orders where id = pg_temp.id('o1')), 'VND', '下单时锁定本币');
select ok((select fx_usd_to_local from orders where id = pg_temp.id('o1')) > 0, '下单时锁定汇率');

-- 客服代客下单
select pg_temp.as_user('0000000a-0000-0000-0000-000000000007');
select lives_ok($$select pg_temp.remember('o3', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":60}]'::jsonb, 'VN', 'full',
  '{"name":"A2","phone":"0900","address":"HCM 2"}'::jsonb, '0000000a-0000-0000-0000-000000000001'))$$, '客服代客下单成功');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":60}]'::jsonb, 'ID', 'full',
  '{"name":"A2","phone":"0900","address":"HCM 2"}'::jsonb, '0000000a-0000-0000-0000-000000000001')$$,
  'P0001', 'country_not_allowed', '客服不能为非负责国家下单');
reset role;
select is((select created_by from orders where id = pg_temp.id('o3')), '0000000a-0000-0000-0000-000000000007'::uuid, '代客订单记录创建人');

-- 工厂与匿名角色不能下单
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)$$, 'P0001', 'forbidden_role', '工厂不能下单');
reset role;
select pg_temp.as_anon();
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)$$, '42501', null, '匿名访客不能调用下单函数');
reset role;

-- 定金订单：两张付款单，金额之和严格等于总额
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o5', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":77}]'::jsonb, 'VN', 'deposit30',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户A：定金30%下单成功');
reset role;
select is((select count(*)::int from payments where order_id = pg_temp.id('o5')), 2, '定金订单生成两张付款单');
select is(
  (select sum(amount_usd) from payments where order_id = pg_temp.id('o5')),
  (select total_usd from orders where id = pg_temp.id('o5')),
  '定金与尾款之和等于总额');
select is(
  (select amount_usd from payments where order_id = pg_temp.id('o5') and kind = 'deposit'),
  round((select total_usd from orders where id = pg_temp.id('o5')) * 0.30, 2),
  '定金按比例四舍五入到 2 位');

-- =====================================================================
-- 二、付款凭证提交（8.1 第 1 行、9.3、9.6）
-- =====================================================================
reset role;
select pg_temp.remember('p1', (select id from payments where order_id = pg_temp.id('o1')));
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select fn_submit_payment(pg_temp.id('p1'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000001'), 'proof-hash-0000000000001', 1000000, null, null)$$,
  '客户A：提交首付凭证成功');
select throws_ok($$select fn_submit_payment(pg_temp.id('p1'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000009'), 'proof-hash-0000000000009', 1000000, null, null)$$,
  'P0001', 'payment_state_invalid', 'submitted 状态下再次提交被拒绝（9.6 第 2 条）');
select throws_ok($$update payments set amount_local = 1 where id = pg_temp.id('p1')$$,
  '42501', null, '客户不能直接修改付款单金额（9.6 第 1 条）');
reset role;
select is((select status::text from payments where id = pg_temp.id('p1')), 'submitted', '提交后付款单为 submitted');
select is((select payment_state::text from orders where id = pg_temp.id('o1')), 'first_review', '提交后订单为 first_review');
select is((select status::text from orders where id = pg_temp.id('o1')), 'payment_review', '提交后订单为 payment_review');
select ok((select account_snapshot from payments where id = pg_temp.id('p1')) is not null, '提交时写入收款账户快照（9.1）');

select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select throws_ok($$select fn_submit_payment(pg_temp.id('p1'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000077'), 'proof-hash-0000000000077', 1, null, null)$$,
  'P0001', 'forbidden_role', '工厂不能提交付款（9.6 第 4 条）');
reset role;

-- =====================================================================
-- 三、财务审核：少付在阈值内记为 partial，订单不生效（8.1 第 3 行、9.6 第 3 条）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is(
  (fn_review_payment(pg_temp.id('p1'), 'approve', round((select amount_local from payments where id = pg_temp.id('p1')) * 0.995, 2)))->>'status',
  'partial', '少付 0.5%（阈值 1% 之内）记为 partial');
select throws_ok($$select fn_review_payment(pg_temp.id('p1'), 'reject', null, null, null, null, null)$$,
  'P0001', 'payment_not_submitted', '已处理的付款单不能再次审核');
reset role;
select is((select status::text from payments where id = pg_temp.id('p1')), 'partial', '付款单为 partial');
select is((select payment_state::text from orders where id = pg_temp.id('o1')), 'first_review', 'partial 时订单 payment_state 不变');
select is((select status::text from orders where id = pg_temp.id('o1')), 'payment_review', 'partial 时订单不生效');
select is((select count(*)::int from sub_order_links where order_id = pg_temp.id('o1')), 0, 'partial 时不拆单');

-- 客户补缴差额（8.1 第 4 行）
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select fn_submit_payment(pg_temp.id('p1'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000002'), 'proof-hash-0000000000002', 50000, null, null)$$,
  'partial 后客户补缴成功');
reset role;

-- 财务按累计实收确认尾差（差额在阈值内）
select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is(
  (fn_review_payment(pg_temp.id('p1'), 'approve',
     (select amount_local - actual_amount from payments where id = pg_temp.id('p1'))))->>'status',
  'approved', '财务按累计实收确认后付款单为 approved');
reset role;
select is((select payment_state::text from orders where id = pg_temp.id('o1')), 'fully_paid', '全款确认后订单 fully_paid');
select is((select status::text from orders where id = pg_temp.id('o1')), 'in_fulfillment', '确认后订单进入备货');
select is((select count(*)::int from sub_order_links where order_id = pg_temp.id('o1')), 1, '确认后按工厂拆出一张备货单（E27 前置）');
select is(
  (select sum(soi.qty) from sub_order_items soi
   join sub_order_links l on l.sub_order_id = soi.sub_order_id
   where l.order_id = pg_temp.id('o1')),
  50::numeric, '备货单数量与订单一致');
select ok(
  not exists (select 1 from sub_order_items soi join sub_order_links l on l.sub_order_id = soi.sub_order_id
              join sub_orders so on so.id = soi.sub_order_id
              where l.order_id = pg_temp.id('o1') and soi.factory_price_cny is null),
  '备货单明细带出厂价快照');

-- =====================================================================
-- 四、超阈值差额：财务暂存，管理员二次确认（9.3 第 5 条、9.6 第 9 条）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o9', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户A：再下一单用于大额差额测试');
select lives_ok($$select fn_submit_payment(
  (select id from payments where order_id = pg_temp.id('o9')),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000090'), 'proof-hash-0000000000090', 1000000, null, null)$$,
  'o9 提交凭证');
reset role;
select pg_temp.remember('p9', (select id from payments where order_id = pg_temp.id('o9')));

select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is(
  (fn_review_payment(pg_temp.id('p9'), 'approve', round((select amount_local from payments where id = pg_temp.id('p9')) * 0.5, 2),
     'BANK-REF-9', 10, '汇差说明'))->>'code',
  'needs_admin_approval', '财务确认差额超阈值，返回 needs_admin_approval');
select throws_ok($$select fn_review_payment(pg_temp.id('p9'), 'approve', 1, null, null, null, null)$$,
  'P0001', 'awaiting_admin_approval', '暂存后财务不得重复确认');
select throws_ok($$select fn_review_payment(pg_temp.id('p9'), 'reject', null, null, null, null, 'x')$$,
  'P0001', 'awaiting_admin_approval', '暂存后财务不得驳回');
reset role;
select is((select status::text from payments where id = pg_temp.id('p9')), 'submitted', '暂存期间付款单保持 submitted');
select is((select payment_state::text from orders where id = pg_temp.id('o9')), 'first_review', '暂存期间订单不生效');
select is((select fee_amount from payments where id = pg_temp.id('p9')), 10::numeric, '暂存时写入手续费（9.3 第 5 条）');
select is((select bank_txn_ref from payments where id = pg_temp.id('p9')), 'BANK-REF-9', '暂存时写入银行流水号');

select pg_temp.as_user('0000000a-0000-0000-0000-00000000000a');
select is(
  (fn_review_payment(pg_temp.id('p9'), 'approve'))->>'status',
  'partial', '管理员二次确认：累计实收仍少于应付，记为 partial');
reset role;
select is((select second_reviewed_by from payments where id = pg_temp.id('p9')), '0000000a-0000-0000-0000-00000000000a'::uuid, '二次确认人记入 second_reviewed_by');
select is((select status::text from payments where id = pg_temp.id('p9')), 'partial', '管理员确认后付款单为 partial');

-- =====================================================================
-- 五、重复凭证（9.3 第 3 条、9.6 第 6 条）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o2', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户A：再下一单（用于重复凭证测试）');
select is(
  (fn_submit_payment((select id from payments where order_id = pg_temp.id('o2')),
     (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
     pg_temp.proof('proof-hash-0000000000002'), 'proof-hash-0000000000002', 1000000, null, null))->>'code',
  'proof_duplicate', '同一凭证第二次提交被拒绝（9.6 第 6 条）');
reset role;
select pg_temp.remember('p2', (select id from payments where order_id = pg_temp.id('o2')));
select is((select status::text from payments where id = pg_temp.id('p2')), 'pending', '重复凭证不改变付款单状态');
select ok(exists (select 1 from audit_logs where action = 'proof_duplicate'), '重复凭证写入审计日志（财务提醒的留痕）');

-- =====================================================================
-- 六、取消（8.1 第 9 行、Q13）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select throws_ok($$select fn_cancel_order(pg_temp.id('o1'))$$, 'P0001', 'refund_flow_required', '已付款订单不能在线取消');
select lives_ok($$select fn_cancel_order(pg_temp.id('o2'))$$, '未付款订单客户可取消');
reset role;
select is((select status::text from orders where id = pg_temp.id('o2')), 'cancelled', '取消后订单为 cancelled');
select is((select cancel_reason from orders where id = pg_temp.id('o2')), 'customer', '取消原因记为 customer');

-- =====================================================================
-- 七、财务驳回与重新提交（8.1 第 5 行、16.2 财务驳回）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o4', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户A：再下一单（驳回测试）');
select lives_ok($$select fn_submit_payment(
  (select id from payments where order_id = pg_temp.id('o4')),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000004'), 'proof-hash-0000000000004', 1000000, null, null)$$, 'o4 提交凭证');
reset role;
select pg_temp.remember('p4', (select id from payments where order_id = pg_temp.id('o4')));

select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select throws_ok($$select fn_review_payment(pg_temp.id('p4'), 'reject', null, null, null, null, null)$$,
  'P0001', 'reject_reason_required', '驳回必须填写原因');
select is(
  (fn_review_payment(pg_temp.id('p4'), 'reject', null, null, null, null, '凭证不清晰'))->>'status',
  'rejected', '财务驳回成功');
reset role;
select is((select payment_state::text from orders where id = pg_temp.id('o4')), 'unpaid', '驳回后订单回到 unpaid');
select is((select status::text from orders where id = pg_temp.id('o4')), 'pending_payment', '驳回后订单回到待付款');
select is((select reject_reason from payments where id = pg_temp.id('p4')), '凭证不清晰', '驳回原因已记录');

select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select fn_submit_payment(pg_temp.id('p4'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000044'), 'proof-hash-0000000000044', 1000000, null, null)$$,
  '驳回后客户可重新提交');
reset role;

-- =====================================================================
-- 八、定金流程（16.2 定金主流程）
-- =====================================================================
-- 尾款单在定金确认前对客户不可见（9.3 第 2 条、0010 R3），ID 在所有者身份下取得
select pg_temp.remember('pb', (select id from payments where order_id = pg_temp.id('o5') and kind = 'balance'));
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select is((select count(*)::int from payments where order_id = pg_temp.id('o5') and kind = 'balance'), 0,
  '定金确认前客户看不到尾款单（9.3 第 2 条）');
select throws_ok($$select fn_submit_payment(
  pg_temp.id('pb'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000055'), 'proof-hash-0000000000055', 1, null, null)$$,
  'P0001', 'payment_state_invalid', '定金未确认前不能提交尾款（8.1 第 6 行）');
select lives_ok($$select fn_submit_payment(
  (select id from payments where order_id = pg_temp.id('o5') and kind = 'deposit'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000056'), 'proof-hash-0000000000056', 1000000, null, null)$$, '提交定金凭证');
reset role;
select pg_temp.remember('pd', (select id from payments where order_id = pg_temp.id('o5') and kind = 'deposit'));
select pg_temp.remember('pb', (select id from payments where order_id = pg_temp.id('o5') and kind = 'balance'));

select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is(
  (fn_review_payment(pg_temp.id('pd'), 'approve', (select amount_local from payments where id = pg_temp.id('pd'))))->>'payment_state',
  'first_confirmed', '定金确认后订单 first_confirmed');
reset role;
select is((select status::text from orders where id = pg_temp.id('o5')), 'in_fulfillment', '定金确认后订单生效并进入备货');
select is((select count(*)::int from sub_order_links where order_id = pg_temp.id('o5')), 1, '定金确认后拆单');

select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select fn_submit_payment(pg_temp.id('pb'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000057'), 'proof-hash-0000000000057', 1000000, null, null)$$, '定金确认后提交尾款凭证');
reset role;
select is((select payment_state::text from orders where id = pg_temp.id('o5')), 'balance_review', '尾款提交后订单 balance_review');

select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is(
  (fn_review_payment(pg_temp.id('pb'), 'approve', (select amount_local from payments where id = pg_temp.id('pb'))))->>'payment_state',
  'fully_paid', '尾款确认后订单 fully_paid');
reset role;
select is((select status::text from orders where id = pg_temp.id('o5')), 'in_fulfillment', '尾款确认不改变备货状态');

-- =====================================================================
-- 九、付款超时（9.3 第 6 条、9.6 第 8 条、E24）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o6', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户A：再下一单（超时测试）');
reset role;
-- 0016：超时从客服审核通过（收款信息生成）时起算
update orders set created_at = now() - interval '100 hours', cs_reviewed_at = now() - interval '100 hours' where id = pg_temp.id('o6');

select set_config('request.jwt.claim.sub', '', true);
set local role service_role;
select ok((select fn_expire_unpaid_orders()) >= 1, '定时任务取消超时未付款的首付订单');
reset role;
select is((select status::text from orders where id = pg_temp.id('o6')), 'cancelled', '超时订单为 cancelled');
select is((select cancel_reason from orders where id = pg_temp.id('o6')), 'payment_timeout', '超时订单原因为 payment_timeout');
select is((select status::text from orders where id = pg_temp.id('o1')), 'in_fulfillment', '已付款订单不受超时影响');

-- 尾款超时只提醒，不取消订单（9.6 第 8 条）
update orders set created_at = now() - interval '200 hours', cs_reviewed_at = now() - interval '200 hours' where id = pg_temp.id('o5');
set local role service_role;
select fn_expire_unpaid_orders();
reset role;
select is((select status::text from orders where id = pg_temp.id('o5')), 'in_fulfillment', '定金订单的尾款超时不取消订单');

-- =====================================================================
-- 十、客服代传凭证（E22、9.6 第 10 条）
-- =====================================================================
reset role;
select pg_temp.remember('p3', (select id from payments where order_id = pg_temp.id('o3')));  -- 客服按 16.1 不能读付款单，ID 在所有者身份下取得
select pg_temp.as_user('0000000a-0000-0000-0000-000000000007');
select throws_ok($$select fn_submit_payment(pg_temp.id('p3'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000070'), 'proof-hash-0000000000070', 1000000, null, '')$$,
  'P0001', 'submit_note_required', '客服代传必须填写备注');
select lives_ok($$select fn_submit_payment(pg_temp.id('p3'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-0000000000071'), 'proof-hash-0000000000071', 1000000, null, '客户微信转账截图')$$,
  '客服代传（填写备注）成功');
reset role;

-- =====================================================================
-- 十一、角色边界（9.6 第 4 条、16.1）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select throws_ok($$select fn_review_payment(pg_temp.id('p3'), 'approve', 1, null, null, null, null)$$,
  'P0001', 'forbidden_role', '客户不能调用财务审核函数');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select throws_ok($$select fn_review_payment(pg_temp.id('p3'), 'approve', 1, null, null, null, null)$$,
  'P0001', 'forbidden_role', '仓库不能调用财务审核函数（9.6 第 4 条）');
reset role;

-- =====================================================================
-- 收尾：资金守恒与审计
-- =====================================================================
select is(
  (select count(*)::int from payments where status = 'approved' and actual_amount < amount_local),
  0, '已确认的付款单实收不少于应付');
select ok(exists (select 1 from audit_logs where table_name = 'payments' and action = 'update'),
  '付款单变更写入审计日志');

select * from finish();
rollback;
