-- =====================================================================
-- 040_review_fixes.test.sql  0010 各项修正的正向与反向用例（编号对应 0010 文件头 R1–R13）
-- 运行：supabase test db（或 supabase/scripts/verify-local.sh）
-- =====================================================================
begin;
-- 0016 起首付凭证须在客服审核通过后才能提交（fn_payments_require_cs_review）。
-- 本文件验证的是审核之后的付款/履约规则，这里让本事务内新建订单默认视为已审核；
-- 审核闸门本身由 070_cs_review.test.sql 覆盖。事务结束回滚，不影响其他文件。
alter table orders alter column cs_review set default 'approved';
set local search_path to extensions, public;

select plan(37);

-- ---------- 夹具 ----------
create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

insert into auth.users (id, email, raw_user_meta_data) values
  ('0000000a-0000-0000-0000-000000000001', 'ca@t', '{"locale":"vi"}'),
  ('0000000a-0000-0000-0000-000000000002', 'cb@t', '{"locale":"id"}'),
  ('0000000a-0000-0000-0000-000000000003', 'f1@t', '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000004', 'f2@t', '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000005', 'w@t',  '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000006', 'fi@t', '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000007', 'csv@t','{"locale":"vi"}'),
  ('0000000a-0000-0000-0000-00000000000a', 'ad@t', '{"locale":"zh"}');

insert into factories (id, code, name, is_public) values
  ('00000000-0000-0000-0000-00000000f002', 'F-0002', '{"zh":"测试厂二"}', true);

update profiles set role = 'customer', country_code = 'VN' where id = '0000000a-0000-0000-0000-000000000001';
update profiles set role = 'customer', country_code = 'ID' where id = '0000000a-0000-0000-0000-000000000002';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '0000000a-0000-0000-0000-000000000003';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f002' where id = '0000000a-0000-0000-0000-000000000004';
update profiles set role = 'warehouse' where id = '0000000a-0000-0000-0000-000000000005';
update profiles set role = 'finance' where id = '0000000a-0000-0000-0000-000000000006';
update profiles set role = 'cs', agent_countries = '{VN}', agent_languages = '{vi}' where id = '0000000a-0000-0000-0000-000000000007';
update profiles set role = 'admin' where id = '0000000a-0000-0000-0000-00000000000a';

-- 订单：o1 定金已确认（两张付款单）；o2 定金未确认（两张付款单）
insert into orders (id, order_no, customer_id, country_code, display_currency, fx_usd_to_local, total_usd, plan, status, payment_state, consignee) values
  ('0000000b-0000-0000-0000-000000000001', 'SO-R-1', '0000000a-0000-0000-0000-000000000001', 'VN', 'VND', 25000, 100, 'deposit30', 'in_fulfillment', 'first_confirmed', '{"name":"A","phone":"1","address":"x"}'),
  ('0000000b-0000-0000-0000-000000000002', 'SO-R-2', '0000000a-0000-0000-0000-000000000001', 'VN', 'VND', 25000, 100, 'deposit30', 'pending_payment', 'unpaid', '{"name":"A","phone":"1","address":"x"}');
insert into order_items (order_id, sku_id, qty, unit_price_usd, line_total_usd) values
  ('0000000b-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000c0001', 10, 10, 100);
insert into payments (id, order_id, kind, amount_usd, amount_local, currency, reference_code, status, actual_amount) values
  ('00000010-0000-0000-0000-000000000001', '0000000b-0000-0000-0000-000000000001', 'deposit', 30, 750000, 'VND', 'PAY-R-1', 'approved', 750000),
  ('00000010-0000-0000-0000-000000000002', '0000000b-0000-0000-0000-000000000001', 'balance', 70, 1750000, 'VND', 'PAY-R-2', 'pending', 0),
  ('00000010-0000-0000-0000-000000000003', '0000000b-0000-0000-0000-000000000002', 'deposit', 30, 750000, 'VND', 'PAY-R-3', 'pending', 0),
  ('00000010-0000-0000-0000-000000000004', '0000000b-0000-0000-0000-000000000002', 'balance', 70, 1750000, 'VND', 'PAY-R-4', 'pending', 0);

-- 备货单：两张属于 o1（F1），放在两个批次
insert into sub_orders (id, ref_no, factory_id, warehouse_id, status) values
  ('0000000c-0000-0000-0000-000000000001', 'FO-R-1', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'batched'),
  ('0000000c-0000-0000-0000-000000000002', 'FO-R-2', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'batched'),
  ('0000000c-0000-0000-0000-000000000003', 'FO-R-3', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'ready_for_batch');
insert into sub_order_links (sub_order_id, order_id) values
  ('0000000c-0000-0000-0000-000000000001', '0000000b-0000-0000-0000-000000000001'),
  ('0000000c-0000-0000-0000-000000000002', '0000000b-0000-0000-0000-000000000001'),
  ('0000000c-0000-0000-0000-000000000003', '0000000b-0000-0000-0000-000000000002');

insert into shipment_batches (id, batch_no, mode, dest_country, status) values
  ('0000000d-0000-0000-0000-000000000001', 'BT-R-1', 'sea_lcl', 'VN', 'export_customs'),
  ('0000000d-0000-0000-0000-000000000002', 'BT-R-2', 'sea_lcl', 'VN', 'packing'),
  ('0000000d-0000-0000-0000-000000000003', 'BT-R-3', 'sea_lcl', 'VN', 'packing');
insert into customs_events (batch_id, node, occurred_at) values
  ('0000000d-0000-0000-0000-000000000001', 'pending_export', now() - interval '2 days'),
  ('0000000d-0000-0000-0000-000000000001', 'exported', now() - interval '2 days'),
  ('0000000d-0000-0000-0000-000000000001', 'released', now() - interval '1 day');
insert into gps_tags (id, tag_code, provider, status) values
  ('0000000f-0000-0000-0000-000000000001', 'MOCK-R1', 'mock', 'bound');
insert into parcels (id, batch_id, order_id, label_no, status, gps_tag_id) values
  ('0000000e-0000-0000-0000-000000000001', '0000000d-0000-0000-0000-000000000001', '0000000b-0000-0000-0000-000000000001', 'LBL-R1', 'gps_attached', '0000000f-0000-0000-0000-000000000001'),
  ('0000000e-0000-0000-0000-000000000002', '0000000d-0000-0000-0000-000000000002', '0000000b-0000-0000-0000-000000000001', 'LBL-R2', 'packing', null);
-- 出库前（仓库内）的点与出库后的点
insert into tracking_points (tag_id, lat, lng, source, recorded_at) values
  ('0000000f-0000-0000-0000-000000000001', 23.10, 113.30, 'gps', now() - interval '3 hours'),
  ('0000000f-0000-0000-0000-000000000001', 22.00, 114.00, 'gps', now());

-- R10 夹具：同一备货单先验收不合格（9 箱），后验收合格（2 箱）
insert into warehouse_receipts (sub_order_id, received_by, received_at, cartons, weight_kg, volume_cbm, photos, qc_result) values
  ('0000000c-0000-0000-0000-000000000003', '0000000a-0000-0000-0000-000000000005', now() - interval '2 days', 9, 90, 0.9, '{a.jpg}', 'fail'),
  ('0000000c-0000-0000-0000-000000000003', '0000000a-0000-0000-0000-000000000005', now() - interval '1 day', 2, 20, 0.2, '{b.jpg}', 'pass');

-- =====================================================================
-- R1 profiles 字段白名单
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000007');
select throws_ok($$update profiles set agent_countries = '{VN,ID}' where id = '0000000a-0000-0000-0000-000000000007'$$,
  'P0001', 'forbidden_profile_field', 'R1 客服不能自行扩大负责国家');
select throws_ok($$update profiles set agent_languages = '{vi,id}' where id = '0000000a-0000-0000-0000-000000000007'$$,
  'P0001', 'forbidden_profile_field', 'R1 客服不能自行修改服务语言');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$update profiles set full_name = 'A2', phone = '0911', company = 'Co', locale = 'en', country_code = 'VN'
  where id = '0000000a-0000-0000-0000-000000000001'$$, 'R1 客户可修改姓名、电话、公司、语言、国家');
select throws_ok($$update profiles set agent_countries = '{ID}' where id = '0000000a-0000-0000-0000-000000000001'$$,
  'P0001', 'forbidden_profile_field', 'R1 客户不能修改客服字段');
select throws_ok($$update profiles set is_active = false where id = '0000000a-0000-0000-0000-000000000001'$$,
  'P0001', 'forbidden_profile_field', 'R1 客户不能修改 is_active（第 5 章）');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-00000000000a');
select lives_ok($$update profiles set agent_countries = '{VN,ID}' where id = '0000000a-0000-0000-0000-000000000007'$$,
  'R1 管理员可分配客服负责国家');
reset role;
update profiles set agent_countries = '{VN}' where id = '0000000a-0000-0000-0000-000000000007';

-- =====================================================================
-- R2 app_settings 不能经 fn_setting_numeric 被非管理员读取
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select throws_ok($$select fn_setting_numeric('payment_variance_threshold')$$, '42501', null,
  'R2 客户不能调用 fn_setting_numeric 读取系统配置');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000007');
select throws_ok($$select fn_setting_numeric('payment_expire_hours')$$, '42501', null,
  'R2 客服不能调用 fn_setting_numeric 读取系统配置');
select is_empty('select * from app_settings', 'R2 客服直接读 app_settings 为空');
reset role;

-- =====================================================================
-- R3 尾款单可见性
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select is((select count(*)::int from payments where order_id = '0000000b-0000-0000-0000-000000000001'), 2,
  'R3 定金已确认：客户可见定金与尾款两张付款单');
select is((select count(*)::int from payments where order_id = '0000000b-0000-0000-0000-000000000002'), 1,
  'R3 定金未确认：客户只看到定金单');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is((select count(*)::int from payments where order_id = '0000000b-0000-0000-0000-000000000002'), 2,
  'R3 财务可见全部付款单');
reset role;

-- =====================================================================
-- R4 收款账户
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select is_empty('select * from payment_accounts', 'R4 工厂读不到收款账户');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select is_empty('select * from payment_accounts', 'R4 仓库读不到收款账户');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select ok((select count(*) from payment_accounts) >= 1, 'R4 客户可读启用中的收款账户');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000007');
select ok((select count(*) from payment_accounts) >= 1, 'R4 客服可读收款账户（发送付款指引）');
reset role;

-- =====================================================================
-- R5 工厂读送货仓库
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select is((select count(*)::int from warehouses), 1, 'R5 工厂可读本厂备货单的送货仓库');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000004');
select is((select count(*)::int from warehouses), 0, 'R5 没有备货单的工厂读不到仓库');
reset role;

-- =====================================================================
-- R6 财务读取范围
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select is((select count(*)::int from profiles where role = 'customer'), 2, 'R6 财务可读客户资料');
select ok((select count(*) from products) >= 2, 'R6 财务可读全部工厂的产品');
select ok((select count(*) from skus) >= 2, 'R6 财务可读全部 SKU');
reset role;

-- =====================================================================
-- R7 客户轨迹：出库前的点不展示
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select is((select count(*)::int from tracking_points), 0, 'R7 批次未出库：客户看不到任何轨迹点');
reset role;

-- R11 一并验证：批次 1 出库，但订单的另一个包裹所在批次 2 仍在 packing
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select lives_ok($$select fn_wh_advance_batch('0000000d-0000-0000-0000-000000000001', 'in_transit')$$, '仓库：批次 1 出库');
reset role;
select is((select status::text from orders where id = '0000000b-0000-0000-0000-000000000001'), 'in_fulfillment',
  'R11 订单另有包裹所在批次未出库时，订单不变为 shipped（8.3）');

select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select is((select count(*)::int from tracking_points), 1, 'R7 出库后客户只看到出库之后的点');
select is((select count(*)::int from tracking_points where lat = 23.10), 0, 'R7 出库前（仓库位置）的点不展示');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000002');
select is((select count(*)::int from tracking_points), 0, 'R7 其他客户看不到轨迹');
reset role;

-- =====================================================================
-- R8 凭证文件必须已存在于 Storage
-- =====================================================================
insert into storage.objects (bucket_id, name) values
  ('payment-proofs', '0000000a-0000-0000-0000-000000000002/2026-11/proof-hash-other-0000001.jpg'),
  ('payment-proofs', '0000000a-0000-0000-0000-000000000001/2026-11/proof-hash-real-00000001.jpg');
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select throws_ok($$select fn_submit_payment('00000010-0000-0000-0000-000000000003',
  (select id from payment_accounts where country_code = 'VN' limit 1),
  '0000000a-0000-0000-0000-000000000001/2026-11/proof-hash-missing-0001.jpg', 'proof-hash-missing-0001', 1, null, null)$$,
  'P0001', 'proof_not_found', 'R8 Storage 中不存在的凭证被拒绝');
select throws_ok($$select fn_submit_payment('00000010-0000-0000-0000-000000000003',
  (select id from payment_accounts where country_code = 'VN' limit 1),
  '0000000a-0000-0000-0000-000000000002/2026-11/proof-hash-other-0000001.jpg', 'proof-hash-other-0000001', 1, null, null)$$,
  'P0001', 'proof_not_found', 'R8 不能使用他人上传的凭证');
select throws_ok($$select fn_submit_payment('00000010-0000-0000-0000-000000000003',
  (select id from payment_accounts where country_code = 'VN' limit 1),
  '0000000a-0000-0000-0000-000000000001/2026-11/proof-hash-real-00000001.jpg', 'proof-hash-forged-000001', 1, null, null)$$,
  'P0001', 'proof_not_found', 'R8 proof_hash 与上传接口计算的哈希不一致被拒绝');
select is((fn_submit_payment('00000010-0000-0000-0000-000000000003',
  (select id from payment_accounts where country_code = 'VN' limit 1),
  '0000000a-0000-0000-0000-000000000001/2026-11/proof-hash-real-00000001.jpg', 'proof-hash-real-00000001', 1, null, null))->>'ok',
  'true', 'R8 本人上传且哈希一致的凭证可以提交');
reset role;

-- =====================================================================
-- R9 产品提交后译文待校对
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
create temp table t_prod as select fn_factory_submit_product(null, 'curtain', '{"zh":"新遮光布"}', null, null,
  '[{"sku_code":"R9-001","moq":10,"factory_price_cny":20}]') as id;
reset role;
select is((select translation_status->>'vi' from products where id = (select id from t_prod)), 'needs_review',
  'R9 工厂提交后 translation_status 标记为 needs_review（7.4）');

-- =====================================================================
-- R10 拼货只累计合格验收
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select fn_wh_add_to_batch('0000000c-0000-0000-0000-000000000003', '0000000d-0000-0000-0000-000000000003');
reset role;
select is((select cartons from parcels where batch_id = '0000000d-0000-0000-0000-000000000003'), 2,
  'R10 包裹件数只取合格验收记录，不累计不合格记录');

-- =====================================================================
-- R12 缺出厂价时拆单明确报错（以所有者身份调用内部函数）
-- =====================================================================
insert into skus (id, product_id, sku_code, moq) values
  ('00000000-0000-0000-0000-0000000c00ff', '00000000-0000-0000-0000-0000000b0001', 'NO-COST', 1);
insert into orders (id, order_no, customer_id, country_code, display_currency, fx_usd_to_local, total_usd, plan, status, payment_state, consignee) values
  ('0000000b-0000-0000-0000-0000000000ff', 'SO-R-FF', '0000000a-0000-0000-0000-000000000001', 'VN', 'VND', 25000, 1, 'full', 'confirmed', 'fully_paid', '{"name":"A"}');
insert into order_items (order_id, sku_id, qty, unit_price_usd, line_total_usd) values
  ('0000000b-0000-0000-0000-0000000000ff', '00000000-0000-0000-0000-0000000c00ff', 1, 1, 1);
select throws_ok($$select fn_dispatch_order('0000000b-0000-0000-0000-0000000000ff')$$,
  'P0001', 'sku_cost_missing', 'R12 缺出厂价时拆单报错，不生成缺明细的备货单');

-- =====================================================================
-- R13 售价自动重算（手算：35.5 CNY ÷ 7.1 × (1 + 0.20) = 6.0000 USD）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-00000000000a');
update pricing_rules set markup_rate = 0.20 where factory_id is null and category is null;
reset role;
select is((select sell_price_usd from sku_prices where sku_id = '00000000-0000-0000-0000-0000000c0001'), 6.0000::numeric,
  'R13 修改全局加价率后已发布 SKU 售价自动重算，与手算一致（T08）');
select is((select sell_price_usd from sku_prices where sku_id = '00000000-0000-0000-0000-0000000c0002'),
  round(12.0 / 7.1 * 1.12, 4), 'R13 未发布产品的售价不随规则变更重算');
insert into fx_rates (quote, rate) values ('CNY', 7.000000);
select is((select sell_price_usd from sku_prices where sku_id = '00000000-0000-0000-0000-0000000c0001'),
  round(35.5 / 7.0 * 1.20, 4), 'R13 录入新的 CNY 汇率后售价自动重算');

select * from finish();
rollback;
