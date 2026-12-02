-- =====================================================================
-- 062_shipment_event_permissions.test.sql  物流事件登记（fn_add_shipment_event）权限测试
-- 覆盖：允许/拒绝角色、客服负责国家、未登录、禁用账号、输入校验、备注 trim、
--       表只追加、读取可见性、created_by 记录。
-- 运行：supabase test db（或 supabase/scripts/verify-local.sh）
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(29);

-- ---------- 夹具 ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000010-0000-0000-0000-000000000001', 'cust-vn@t',  '{"locale":"vi"}'),
  ('00000010-0000-0000-0000-000000000002', 'cust-id@t',  '{"locale":"id"}'),
  ('00000010-0000-0000-0000-000000000003', 'cs-vn@t',    '{"locale":"vi"}'),
  ('00000010-0000-0000-0000-000000000004', 'cs-lead@t',  '{"locale":"zh"}'),
  ('00000010-0000-0000-0000-000000000005', 'cs-dis@t',   '{"locale":"vi"}'),
  ('00000010-0000-0000-0000-000000000006', 'wh@t',       '{"locale":"zh"}'),
  ('00000010-0000-0000-0000-000000000007', 'wh-dis@t',   '{"locale":"zh"}'),
  ('00000010-0000-0000-0000-000000000008', 'fac@t',      '{"locale":"zh"}'),
  ('00000010-0000-0000-0000-000000000009', 'fin@t',      '{"locale":"zh"}'),
  ('00000010-0000-0000-0000-00000000000a', 'ad@t',       '{"locale":"zh"}');

update profiles set role = 'customer', country_code = 'VN' where id = '00000010-0000-0000-0000-000000000001';
update profiles set role = 'customer', country_code = 'ID' where id = '00000010-0000-0000-0000-000000000002';
update profiles set role = 'cs', agent_countries = '{VN}', agent_languages = '{vi}' where id = '00000010-0000-0000-0000-000000000003';
update profiles set role = 'cs_lead', agent_countries = '{VN,ID}', agent_languages = '{vi,id}' where id = '00000010-0000-0000-0000-000000000004';
update profiles set role = 'cs', agent_countries = '{VN}', is_active = false where id = '00000010-0000-0000-0000-000000000005';
update profiles set role = 'warehouse' where id = '00000010-0000-0000-0000-000000000006';
update profiles set role = 'warehouse', is_active = false where id = '00000010-0000-0000-0000-000000000007';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '00000010-0000-0000-0000-000000000008';
update profiles set role = 'finance' where id = '00000010-0000-0000-0000-000000000009';
update profiles set role = 'admin' where id = '00000010-0000-0000-0000-00000000000a';

-- 合格收款账户（VN bank，下单需要，参考 060）
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('VN', 'bank', '{"en":"Test Bank","vi":"Test Bank","zh":"测试银行"}', 'Veluno Test Account', '1900123456789', 'VND', '{"bank":"TestBank"}', true);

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

-- ---------- 订单夹具 ----------
-- o_vn：customer VN 下单，再模拟付款完成（客服只能登记已付款订单，见 fn_order_visible）
select pg_temp.as_user('00000010-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o_vn', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '下单 VN');
reset role;
update orders set payment_state = 'fully_paid', status = 'in_fulfillment' where id = pg_temp.id('o_vn');

-- o_id：customer ID 的订单（直接插入，用于客服非负责国家 / cs_lead 任意国家场景）
insert into orders (id, order_no, customer_id, country_code, display_currency, fx_usd_to_local, total_usd, plan, status, payment_state, consignee) values
  ('00000011-0000-0000-0000-000000000002', 'SO-SHIP-ID', '00000010-0000-0000-0000-000000000002', 'ID', 'IDR', 16000, 100, 'full', 'in_fulfillment', 'fully_paid', '{"name":"B","phone":"0901","address":"JKT 1"}');
select pg_temp.remember('o_id', '00000011-0000-0000-0000-000000000002');

-- =====================================================================
-- 一、允许的角色：cs（负责国家）、cs_lead（任意国家）、admin
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-000000000003');
select lives_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  'cs 给负责国家订单登记成功');
reset role;

select is(
  (select created_by from shipment_events where order_id = pg_temp.id('o_vn') order by id desc limit 1),
  '00000010-0000-0000-0000-000000000003'::uuid,
  'created_by 记录调用者 uid');

select pg_temp.as_user('00000010-0000-0000-0000-000000000004');
select lives_ok($$select fn_add_shipment_event(pg_temp.id('o_id'), 'packing', now(), null)$$,
  'cs_lead 给任意国家订单登记成功');
reset role;

select pg_temp.as_user('00000010-0000-0000-0000-00000000000a');
select lives_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'departed', now(), null)$$,
  'admin 登记成功');
reset role;

-- 注意：warehouse 虽在角色允许列表里，但 fn_order_visible 未把 warehouse 纳入可见角色，
-- 导致 warehouse 登记被 forbidden_role 拒绝（与函数注释「仓库可登记」不符，见汇报）。
select pg_temp.as_user('00000010-0000-0000-0000-000000000006');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  'P0001', 'forbidden_role', 'warehouse 登记被拒（实际行为，见汇报）');
reset role;

-- =====================================================================
-- 二、拒绝的角色：customer / factory / finance
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-000000000001');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  'P0001', 'forbidden_role', 'customer 被拒');
reset role;
select pg_temp.as_user('00000010-0000-0000-0000-000000000008');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  'P0001', 'forbidden_role', 'factory 被拒');
reset role;
select pg_temp.as_user('00000010-0000-0000-0000-000000000009');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  'P0001', 'forbidden_role', 'finance 被拒');
reset role;

-- =====================================================================
-- 三、cs 给非负责国家订单登记被拒
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-000000000003');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_id'), 'packing', now(), null)$$,
  'P0001', 'forbidden_role', 'cs 给非负责国家订单被拒');
reset role;

-- =====================================================================
-- 四、未登录（anon）
-- =====================================================================
select pg_temp.as_anon();
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  '42501', null, 'anon 调用被拒（无 execute 权限）');
reset role;

-- =====================================================================
-- 五、被禁用账号（is_active = false）
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-000000000005');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  'P0001', 'forbidden_role', '禁用 cs 被拒');
reset role;
select pg_temp.as_user('00000010-0000-0000-0000-000000000007');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), null)$$,
  'P0001', 'forbidden_role', '禁用 warehouse 被拒');
reset role;

-- =====================================================================
-- 六、输入校验
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-00000000000a');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'bad_node', now(), null)$$,
  'P0001', 'shipment_node_invalid', '节点名非法被拒');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', null, null)$$,
  'P0001', 'occurred_at_required', 'occurred_at 为空被拒');
select throws_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now() + interval '2 hours', null)$$,
  'P0001', 'occurred_at_in_future', 'occurred_at 未来超 1 小时被拒');
select lives_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now() + interval '30 minutes', null)$$,
  'occurred_at 晚 30 分钟成功');
select throws_ok($$select fn_add_shipment_event('00000000-0000-0000-0000-000000000000', 'packing', now(), null)$$,
  'P0001', 'order_not_found', '订单不存在被拒');
reset role;

-- =====================================================================
-- 七、备注 trim
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-00000000000a');
select lives_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), '   ')$$,
  '空白 note 登记成功');
select ok((select note is null from shipment_events where order_id = pg_temp.id('o_vn') order by id desc limit 1),
  '空白 note 存为 NULL');
select lives_ok($$select fn_add_shipment_event(pg_temp.id('o_vn'), 'packing', now(), '  hello world  ')$$,
  '带空格 note 登记成功');
select is((select note from shipment_events where order_id = pg_temp.id('o_vn') order by id desc limit 1),
  'hello world', 'note 前后空格被去掉');
reset role;

-- =====================================================================
-- 八、表本身只追加（无 INSERT/UPDATE/DELETE 策略）
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-000000000001');
select throws_ok($$insert into shipment_events (order_id, node) values (pg_temp.id('o_vn'), 'packing')$$,
  '42501', null, 'customer 直接 insert 被拒');
reset role;

-- warehouse 的 UPDATE/DELETE：RLS 有 SELECT 策略但无 UPDATE/DELETE 策略，
-- 因此 UPDATE/DELETE 用 SELECT 策略过滤行，warehouse 看不到行 → 影响 0 行（不报错）
select pg_temp.as_user('00000010-0000-0000-0000-000000000006');
update shipment_events set note = 'hacked';
reset role;
select ok(not exists (select 1 from shipment_events where note = 'hacked'),
  'warehouse 直接 update 影响 0 行（RLS 看不到行）');

select pg_temp.as_user('00000010-0000-0000-0000-000000000006');
delete from shipment_events;
reset role;
select ok((select count(*) from shipment_events) > 0,
  'warehouse 直接 delete 影响 0 行（事件仍在）');

-- =====================================================================
-- 九、读取可见性（select 策略 fn_order_visible）
-- =====================================================================
select pg_temp.as_user('00000010-0000-0000-0000-000000000001');
select ok((select count(*) from shipment_events where order_id = pg_temp.id('o_vn')) >= 1,
  '客户读到自己的事件');
select is_empty('select * from shipment_events where order_id = pg_temp.id(''o_id'')',
  '客户读不到别人订单的事件');
reset role;

select pg_temp.as_user('00000010-0000-0000-0000-000000000008');
select is_empty('select * from shipment_events', '工厂读不到任何事件');
reset role;

select pg_temp.as_user('00000010-0000-0000-0000-000000000003');
select is_empty('select * from shipment_events where order_id = pg_temp.id(''o_id'')',
  'cs 读不到非负责国家订单的事件');
reset role;

select * from finish();
rollback;
