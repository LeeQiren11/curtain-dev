-- =====================================================================
-- 010_rls_matrix.test.sql  手册 16.1 权限矩阵（正向与反向）
-- 用真实角色（set local role + JWT sub）逐格验证。期望为空或被拒绝的，全部断言为反向用例。
-- 运行：supabase test db
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(61);

-- ---------- 测试夹具（以超级用户身份建立） ----------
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

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000000a-0000-0000-0000-000000000001', 'ca@t', '{"locale":"vi"}'),  -- 客户 A（越南）
  ('0000000a-0000-0000-0000-000000000002', 'cb@t', '{"locale":"id"}'),  -- 客户 B（印尼）
  ('0000000a-0000-0000-0000-000000000003', 'f1@t', '{"locale":"zh"}'),  -- 工厂 F1（seed 厂家 f001）
  ('0000000a-0000-0000-0000-000000000004', 'f2@t', '{"locale":"zh"}'),  -- 工厂 F2
  ('0000000a-0000-0000-0000-000000000005', 'w@t',  '{"locale":"zh"}'),  -- 仓库
  ('0000000a-0000-0000-0000-000000000006', 'fi@t', '{"locale":"zh"}'),  -- 财务
  ('0000000a-0000-0000-0000-000000000007', 'csv@t','{"locale":"vi"}'),  -- 客服（越南）
  ('0000000a-0000-0000-0000-000000000008', 'csi@t','{"locale":"id"}'),  -- 客服（印尼）
  ('0000000a-0000-0000-0000-000000000009', 'csl@t','{"locale":"zh"}'),  -- 客服主管
  ('0000000a-0000-0000-0000-00000000000a', 'ad@t', '{"locale":"zh"}');  -- 管理员

insert into factories (id, code, name, is_public) values
  ('00000000-0000-0000-0000-00000000f002', 'F-0002', '{"zh":"测试厂二"}', true);

update profiles set role = 'customer', country_code = 'VN' where id = '0000000a-0000-0000-0000-000000000001';
update profiles set role = 'customer', country_code = 'ID' where id = '0000000a-0000-0000-0000-000000000002';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '0000000a-0000-0000-0000-000000000003';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f002' where id = '0000000a-0000-0000-0000-000000000004';
update profiles set role = 'warehouse' where id = '0000000a-0000-0000-0000-000000000005';
update profiles set role = 'finance' where id = '0000000a-0000-0000-0000-000000000006';
update profiles set role = 'cs', agent_countries = '{VN}', agent_languages = '{vi}' where id = '0000000a-0000-0000-0000-000000000007';
update profiles set role = 'cs', agent_countries = '{ID}', agent_languages = '{id}' where id = '0000000a-0000-0000-0000-000000000008';
update profiles set role = 'cs_lead' where id = '0000000a-0000-0000-0000-000000000009';
update profiles set role = 'admin' where id = '0000000a-0000-0000-0000-00000000000a';

insert into orders (id, order_no, customer_id, country_code, display_currency, fx_usd_to_local, total_usd, plan, status, payment_state, consignee, created_by) values
  ('0000000b-0000-0000-0000-000000000001', 'SO-T-1', '0000000a-0000-0000-0000-000000000001', 'VN', 'VND', 25000, 100, 'full', 'confirmed', 'first_confirmed', '{"name":"A","phone":"1","address":"x","city":"HCM","postal_code":"7"}', null),
  ('0000000b-0000-0000-0000-000000000002', 'SO-T-2', '0000000a-0000-0000-0000-000000000002', 'ID', 'IDR', 16000, 50, 'full', 'pending_payment', 'unpaid', '{"name":"B"}', null),
  ('0000000b-0000-0000-0000-000000000003', 'SO-T-3', '0000000a-0000-0000-0000-000000000001', 'VN', 'VND', 25000, 30, 'full', 'pending_payment', 'unpaid', '{"name":"A"}', '0000000a-0000-0000-0000-000000000007');

insert into order_items (order_id, sku_id, qty, unit_price_usd, line_total_usd) values
  ('0000000b-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c0001', 10, 10, 100);

insert into payments (id, order_id, kind, amount_usd, amount_local, currency, reference_code, status) values
  ('00000010-0000-0000-0000-000000000001', '0000000b-0000-0000-0000-000000000001', 'full', 100, 2500000, 'VND', 'PAY-VN-T1', 'approved');

insert into sub_orders (id, ref_no, factory_id, warehouse_id, status) values
  ('0000000c-0000-0000-0000-000000000001', 'FO-T-1', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'in_production'),
  ('0000000c-0000-0000-0000-000000000002', 'FO-T-2', '00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-00000000a001', 'accepted');
insert into sub_order_links (sub_order_id, order_id) values
  ('0000000c-0000-0000-0000-000000000001', '0000000b-0000-0000-0000-000000000001'),
  ('0000000c-0000-0000-0000-000000000002', '0000000b-0000-0000-0000-000000000001');
insert into sub_order_items (sub_order_id, sku_id, qty, factory_price_cny) values
  ('0000000c-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c0001', 10, 35.5),
  ('0000000c-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000c0002', 5, 12);

insert into shipment_batches (id, batch_no, mode, dest_country, status) values
  ('0000000d-0000-0000-0000-000000000001', 'BT-T-1', 'sea_lcl', 'VN', 'in_transit');
insert into gps_tags (id, tag_code, provider, status) values
  ('0000000f-0000-0000-0000-000000000001', 'MOCK-T1', 'mock', 'bound');
insert into parcels (id, batch_id, order_id, label_no, status, gps_tag_id) values
  ('0000000e-0000-0000-0000-000000000001', '0000000d-0000-0000-0000-000000000001', '0000000b-0000-0000-0000-000000000001', 'LBL-T1', 'gps_attached', '0000000f-0000-0000-0000-000000000001');
insert into tracking_points (tag_id, lat, lng, source, recorded_at) values
  ('0000000f-0000-0000-0000-000000000001', 10.7, 106.7, 'gps', now());
insert into customs_events (batch_id, node, occurred_at) values
  ('0000000d-0000-0000-0000-000000000001', 'pending_export', now());

-- =====================================================================
-- 匿名访客（16.1 匿名行）
-- =====================================================================
select pg_temp.as_anon();
select is((select count(*)::int from countries), 4, '匿名：可读全部国家配置（公开字段）');
select ok((select count(*) from v_public_skus) >= 1, '匿名：可经 v_public_skus 读公开含税价');
select is_empty('select * from orders', '匿名：读不到订单');
select is_empty('select * from payments', '匿名：读不到付款单');
select is_empty('select * from products', '匿名：不能直接读产品表，只能走公开视图');
reset role;

-- =====================================================================
-- 客户 A（16.1 客户行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select is((select count(*)::int from orders), 2, '客户A：只看到本人的 2 张订单');
select is((select count(*)::int from orders where id = '0000000b-0000-0000-0000-000000000002'), 0, '客户A：看不到客户B的订单');
select is((select count(*)::int from payments), 1, '客户A：只看到本人订单的付款单');
select is_empty('select * from sku_costs', '客户A：读不到出厂价');
select is_empty('select * from pricing_rules', '客户A：读不到加价规则');
select is_empty('select * from sub_order_links', '客户A：读不到备货单与订单对应关系');
select is_empty('select * from factory_private', '客户A：读不到厂家联系方式');
select is((select count(*)::int from parcels), 1, '客户A：批次进入 in_transit 后可见本人包裹');
select is((select count(*)::int from tracking_points), 1, '客户A：可见本人包裹的轨迹点');
select is_empty('select * from leads', '客户A：读不到询盘');
select throws_ok(
  $$update profiles set role = 'admin' where id = '0000000a-0000-0000-0000-000000000001'$$,
  'P0001', 'forbidden_profile_field', '客户A：不能自行修改 role（触发器拦截）');
select throws_ok(
  $$delete from audit_logs$$,
  '42501', null, '客户A：不能删除审计日志');
reset role;

-- =====================================================================
-- 客户 B（跨客户隔离）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000002');
select is((select count(*)::int from orders), 1, '客户B：只看到本人订单');
select is((select count(*)::int from parcels), 0, '客户B：看不到客户A的包裹');
select is((select count(*)::int from tracking_points), 0, '客户B：看不到客户A的轨迹');
reset role;

-- =====================================================================
-- 工厂 F1（16.1 工厂行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select is((select count(*)::int from sub_orders), 1, '工厂F1：只看到本厂备货单');
select is((select count(*)::int from sub_orders where id = '0000000c-0000-0000-0000-000000000002'), 0, '工厂F1：读不到其他工厂的备货单');
select is((select count(*)::int from sub_order_items), 1, '工厂F1：只看到本厂备货单的明细');
select is_empty('select * from orders', '工厂F1：读不到订单');
select is_empty('select * from payments', '工厂F1：读不到付款');
select is((select count(*)::int from sku_costs), 2, '工厂F1：可读本厂产品的出厂价');
select is_empty('select * from sku_prices', '工厂F1：读不到售价');
select is_empty('select * from sub_order_links', '工厂F1：读不到备货单与订单对应关系');
select is_empty('select * from factory_private', '工厂F1：读不到厂家联系方式');
select is_empty('select * from v_warehouse_pick', '工厂F1：读不到仓库拼货视图');
reset role;

-- =====================================================================
-- 仓库（16.1 仓库行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select is((select count(*)::int from sub_orders), 2, '仓库：可读备货单（拼货所需）');
select is_empty('select * from orders', '仓库：读不到订单');
select is_empty('select * from payments', '仓库：读不到付款');
select is_empty('select * from sku_costs', '仓库：读不到出厂价');
select is_empty('select * from sub_order_links', '仓库：不能直接读备货单与订单对应关系');
select ok((select count(*) from v_warehouse_pick) >= 1, '仓库：经 v_warehouse_pick 可看到拼货对应');
reset role;

-- =====================================================================
-- 财务（16.1 财务行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is((select count(*)::int from orders), 3, '财务：可读全部订单');
select is((select count(*)::int from payments), 1, '财务：可读全部付款单');
select is((select count(*)::int from sub_order_links), 2, '财务：可读备货单与订单对应关系');
select ok((select count(*) from pricing_rules) >= 1, '财务：可读加价规则');
select throws_ok(
  $$update orders set note = 'x'$$,
  '42501', null, '财务：不能直接 update 订单（只能经 fn_*）');
reset role;

-- =====================================================================
-- 客服 VN（16.1 客服行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000007');
select is((select count(*)::int from orders where id = '0000000b-0000-0000-0000-000000000001'), 1, '客服VN：可见本国已确认订单');
select is((select count(*)::int from orders where id = '0000000b-0000-0000-0000-000000000002'), 0, '客服VN：看不到印尼客户的订单');
select is((select count(*)::int from orders where id = '0000000b-0000-0000-0000-000000000003'), 1, '客服VN：可见本人代客创建的未付款订单');
select is_empty('select * from payments', '客服VN：付款单不可见（只能看到订单状态）');
select is_empty('select * from sku_costs', '客服VN：读不到出厂价');
select is_empty('select * from pricing_rules', '客服VN：读不到加价规则');
select ok((select count(*) from sku_prices) >= 1, '客服VN：可读售价');
select is((select count(*)::int from profiles where role = 'customer' and id in ('0000000a-0000-0000-0000-000000000001', '0000000a-0000-0000-0000-000000000002')), 1, '客服VN：只看到本国客户资料');
reset role;

-- =====================================================================
-- 客服 ID（跨国家隔离）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000008');
select is((select count(*)::int from orders where id = '0000000b-0000-0000-0000-000000000001'), 0, '客服ID：看不到越南订单');
reset role;

-- =====================================================================
-- 客服主管（16.1 客服主管行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000009');
select is((select count(*)::int from orders where id = '0000000b-0000-0000-0000-000000000001'), 1, '客服主管：可见全部国家的已确认订单');
-- 2026-12-02 负责人新流程（0016）：订单先由客服审核，客服主管须看到全部国家的待审核订单
select is((select count(*)::int from orders where id in ('0000000b-0000-0000-0000-000000000002', '0000000b-0000-0000-0000-000000000003')), 2, '客服主管：可见全部国家的待审核订单（0016 客服审核）');
select is((select count(*)::int from profiles where role = 'customer'), 2, '客服主管：可见全部客户资料');
reset role;

-- =====================================================================
-- 管理员（16.1 管理员行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-00000000000a');
select is((select count(*)::int from orders), 3, '管理员：可读全部订单');
select is((select count(*)::int from app_settings), 5, '管理员：可读全部系统配置');
select is((select count(*)::int from sub_order_links), 2, '管理员：可读备货单与订单对应关系');
select throws_ok(
  $$update orders set note = 'x'$$,
  '42501', null, '管理员：不能直接 update 订单（0003 收回写权限）');
select ok((select count(*) from audit_logs) >= 1, '管理员：可读审计日志');
reset role;

-- =====================================================================
-- 数据变更后的时间窗口（13.4）：批次回到 packing，客户应立即看不到包裹
-- =====================================================================
update shipment_batches set status = 'packing' where id = '0000000d-0000-0000-0000-000000000001';
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select is((select count(*)::int from parcels), 0, '客户A：批次未进入 in_transit 时看不到包裹');
select is((select count(*)::int from tracking_points), 0, '客户A：批次未出库时看不到轨迹');
reset role;

-- =====================================================================
-- 审计触发器覆盖（手册 6.4、8.3、0007）
-- =====================================================================
select ok(exists (select 1 from audit_logs where table_name = 'shipment_batches'), '审计：批次变更已写入审计日志（0007）');

select * from finish();
rollback;
