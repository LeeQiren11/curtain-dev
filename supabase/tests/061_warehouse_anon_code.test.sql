-- =====================================================================
-- 061_warehouse_anon_code.test.sql  仓库匿名代号（0014）
-- 覆盖：仓库拿 recipient_code、视图去掉五个客户资料列、代号唯一、
--       下单自动带代号、其他角色读视图为空、禁用仓库读不到。
-- 运行：supabase test db（或 supabase/scripts/verify-local.sh）
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(17);

-- ---------- 夹具 ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('0000000f-0000-0000-0000-000000000001', 'cust@t', '{"locale":"vi"}'),
  ('0000000f-0000-0000-0000-000000000002', 'wh@t',   '{"locale":"zh"}'),
  ('0000000f-0000-0000-0000-000000000003', 'whd@t',  '{"locale":"zh"}'),
  ('0000000f-0000-0000-0000-000000000004', 'fin@t',  '{"locale":"zh"}'),
  ('0000000f-0000-0000-0000-000000000005', 'cs@t',   '{"locale":"vi"}'),
  ('0000000f-0000-0000-0000-000000000006', 'fac@t',  '{"locale":"zh"}');

update profiles set role = 'customer', country_code = 'VN' where id = '0000000f-0000-0000-0000-000000000001';
update profiles set role = 'warehouse' where id = '0000000f-0000-0000-0000-000000000002';
update profiles set role = 'warehouse', is_active = false where id = '0000000f-0000-0000-0000-000000000003';
update profiles set role = 'finance' where id = '0000000f-0000-0000-0000-000000000004';
update profiles set role = 'cs', agent_countries = '{VN}' where id = '0000000f-0000-0000-0000-000000000005';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '0000000f-0000-0000-0000-000000000006';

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
-- 以所有者身份读取订单代号：仓库角色读不到 orders（RLS），但视图对比需要订单的真实代号
create or replace function pg_temp.order_code(p_k text) returns text
language sql security definer set search_path = pg_temp, public as $$
  select o.recipient_code from orders o where o.id = pg_temp.id(p_k)
$$;

-- =====================================================================
-- 一、fn_create_order 下单自动带代号，且两个订单代号不同
-- =====================================================================
select pg_temp.as_user('0000000f-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o1', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '下单1成功（自动带代号）');
select lives_ok($$select pg_temp.remember('o2', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":60}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '下单2成功（自动带代号）');
reset role;

select ok((select recipient_code ~ '^R[0-9]{6}$' from orders where id = pg_temp.id('o1')),
  '订单1代号格式 R+6位数字');
select ok((select recipient_code ~ '^R[0-9]{6}$' from orders where id = pg_temp.id('o2')),
  '订单2代号格式 R+6位数字');
select isnt((select recipient_code from orders where id = pg_temp.id('o1')),
            (select recipient_code from orders where id = pg_temp.id('o2')), '两个订单代号不同');

-- =====================================================================
-- 二、手工造一条备货单关联 o1，让视图有数据
-- =====================================================================
insert into sub_orders (id, ref_no, factory_id, warehouse_id, status) values
  ('0000000f-0000-0000-0000-000000000010', 'FO-ANON-1', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'dispatched');
insert into sub_order_items (sub_order_id, sku_id, qty, factory_price_cny) values
  ('0000000f-0000-0000-0000-000000000010', '00000000-0000-0000-0000-0000000c0001', 50, 35.5);
insert into sub_order_links (sub_order_id, order_id) values
  ('0000000f-0000-0000-0000-000000000010', pg_temp.id('o1'));

-- 仓库经视图拿到的代号等于订单代号（场景 1）
select pg_temp.as_user('0000000f-0000-0000-0000-000000000002');
select is(
  (select recipient_code from v_warehouse_pick where sub_order_id = '0000000f-0000-0000-0000-000000000010'),
  pg_temp.order_code('o1'),
  '仓库经视图拿到的代号等于订单代号');
reset role;

-- =====================================================================
-- 三、视图不再有五个客户资料列（场景 2）
-- =====================================================================
select hasnt_column('public', 'v_warehouse_pick', 'consignee_name', '视图无 consignee_name');
select hasnt_column('public', 'v_warehouse_pick', 'consignee_phone', '视图无 consignee_phone');
select hasnt_column('public', 'v_warehouse_pick', 'consignee_address', '视图无 consignee_address');
select hasnt_column('public', 'v_warehouse_pick', 'consignee_city', '视图无 consignee_city');
select hasnt_column('public', 'v_warehouse_pick', 'consignee_postal_code', '视图无 consignee_postal_code');

select pg_temp.as_user('0000000f-0000-0000-0000-000000000002');
select throws_ok($$select consignee_name from v_warehouse_pick$$, '42703', null,
  '仓库 select consignee_name 报列不存在');
reset role;

-- =====================================================================
-- 四、其他角色读视图仍为空（场景 5）
-- =====================================================================
select pg_temp.as_user('0000000f-0000-0000-0000-000000000001');
select is_empty('select * from v_warehouse_pick', '客户：读视图为空');
select pg_temp.as_user('0000000f-0000-0000-0000-000000000006');
select is_empty('select * from v_warehouse_pick', '工厂：读视图为空');
select pg_temp.as_user('0000000f-0000-0000-0000-000000000005');
select is_empty('select * from v_warehouse_pick', '客服：读视图为空');
select pg_temp.as_user('0000000f-0000-0000-0000-000000000004');
select is_empty('select * from v_warehouse_pick', '财务：读视图为空');
reset role;

-- =====================================================================
-- 五、被禁用的仓库账号读视图为空（场景 6）
-- =====================================================================
select pg_temp.as_user('0000000f-0000-0000-0000-000000000003');
select is_empty('select * from v_warehouse_pick', '禁用仓库：读视图为空');
reset role;

select * from finish();
rollback;
