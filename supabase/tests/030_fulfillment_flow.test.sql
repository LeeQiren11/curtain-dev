-- =====================================================================
-- 030_fulfillment_flow.test.sql  工厂接单发货、仓库收货放行、拼货、GPS、报关、批次、产品与厂家审核
-- 对应手册 8.2、8.3、13.2、13.6、7.4、16.2（全款主流程、定金主流程、多厂家拆单）
-- =====================================================================
begin;
-- 0016 起首付凭证须在客服审核通过后才能提交（fn_payments_require_cs_review）。
-- 本文件验证的是审核之后的付款/履约规则，这里让本事务内新建订单默认视为已审核；
-- 审核闸门本身由 070_cs_review.test.sql 覆盖。事务结束回滚，不影响其他文件。
alter table orders alter column cs_review set default 'approved';
set local search_path to extensions, public;

select plan(90);

-- ---------- 夹具 ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('0000000a-0000-0000-0000-000000000001', 'ca@t', '{"locale":"vi"}'),
  ('0000000a-0000-0000-0000-000000000003', 'f1@t', '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000005', 'w@t',  '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-000000000006', 'fi@t', '{"locale":"zh"}'),
  ('0000000a-0000-0000-0000-00000000000a', 'ad@t', '{"locale":"zh"}');
update profiles set role = 'customer', country_code = 'VN' where id = '0000000a-0000-0000-0000-000000000001';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '0000000a-0000-0000-0000-000000000003';
update profiles set role = 'warehouse' where id = '0000000a-0000-0000-0000-000000000005';
update profiles set role = 'finance' where id = '0000000a-0000-0000-0000-000000000006';
update profiles set role = 'admin' where id = '0000000a-0000-0000-0000-00000000000a';

-- 收款账户闸门（0013）：paid_full_order 夹具会走 fn_create_order 下单，需一条合格银行账户。
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('VN', 'bank', '{"en":"Fixture bank","vi":"Fixture bank","zh":"测试银行"}', 'Veluno Test Account', '1900123456789', 'VND', '{"bank":"TestBank"}', true);

insert into gps_tags (tag_code, provider, status) values ('MOCK-T1', 'mock', 'in_stock'), ('MOCK-T2', 'mock', 'in_stock');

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

-- 以所有者身份完成一笔全款订单到拆单（用于夹具）
create or replace function pg_temp.paid_full_order(p_qty numeric, p_key text) returns void
language plpgsql security definer set search_path = pg_temp, public as $$
declare
  v_order uuid;
  v_pay uuid;
  v_acc uuid;
begin
  perform set_config('request.jwt.claim.sub', '0000000a-0000-0000-0000-000000000001', true);
  v_order := fn_create_order(jsonb_build_array(jsonb_build_object('sku_id', '00000000-0000-0000-0000-0000000c0001', 'qty', p_qty)),
                             'VN', 'full', '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb);
  select id into v_pay from payments where order_id = v_order;
  select id into v_acc from payment_accounts where country_code = 'VN' and is_active limit 1;
  perform fn_submit_payment(v_pay, v_acc, pg_temp.proof('proof-hash-fulfil-' || p_key || '-000000'),
                            'proof-hash-fulfil-' || p_key || '-000000', 1000000, null, null);
  perform set_config('request.jwt.claim.sub', '0000000a-0000-0000-0000-000000000006', true);
  perform fn_review_payment(v_pay, 'approve', (select amount_local from payments where id = v_pay));
  perform set_config('request.jwt.claim.sub', '', true);
  insert into t_ids values (p_key || '-order', v_order), (p_key || '-payment', v_pay)
  on conflict (k) do update set v = excluded.v;
  insert into t_ids select p_key || '-sub', sub_order_id from sub_order_links where order_id = v_order
  on conflict (k) do update set v = excluded.v;
end $$;

-- =====================================================================
-- 一、全款主流程：拆单后工厂接单、生产、发货（8.2 工厂端）
-- =====================================================================
select pg_temp.paid_full_order(50, 'f');
select is((select count(*)::int from sub_order_links where order_id = pg_temp.id('f-order')), 1, '全款确认后拆出一张备货单（多厂家订单按工厂拆分，16.2）');
select is((select status::text from sub_orders where id = pg_temp.id('f-sub')), 'dispatched', '新备货单为 dispatched');
select is((select count(*)::int from sub_order_items where sub_order_id = pg_temp.id('f-sub')), 1, '备货单明细按 SKU 拆分');
select is((select factory_price_cny from sub_order_items where sub_order_id = pg_temp.id('f-sub')), 35.5::numeric, '备货单明细带出厂价快照');

-- 工厂只看到本厂备货单，客户与售价不可见（16.1）
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select is((select count(*)::int from sub_orders), 1, '工厂F1：只看到本厂备货单');
select is_empty('select * from sub_order_links', '工厂F1：读不到备货单与订单对应（16.1 第 6 条）');
select throws_ok($$select fn_factory_accept('00000000-0000-0000-0000-00000000dead')$$,
  'P0001', 'sub_order_not_found', '工厂接单：不存在的备货单报不存在（不泄露他厂信息）');
select lives_ok($$select fn_factory_accept(pg_temp.id('f-sub'))$$, '工厂接单成功');
select throws_ok($$select fn_factory_accept(pg_temp.id('f-sub'))$$, 'P0001', 'sub_order_state_invalid', '重复接单被拒绝');
select lives_ok($$select fn_factory_start(pg_temp.id('f-sub'))$$, '工厂开始生产');
select throws_ok($$select fn_factory_ship(pg_temp.id('f-sub'), '', 'TRK-1', current_date + 10)$$,
  'P0001', 'shipping_info_required', '发货必须填写承运商');
select throws_ok($$select fn_factory_ship(pg_temp.id('f-sub'), 'DHL', 'TRK-1', current_date - 1)$$,
  'P0001', 'expected_arrival_invalid', '预计到仓日期不能早于今天');
select lives_ok($$select fn_factory_ship(pg_temp.id('f-sub'), 'DHL', 'TRK-1', current_date + 10)$$, '工厂发货并填写预计到仓日期（E18）');
select throws_ok($$select fn_wh_release(pg_temp.id('f-sub'))$$, 'P0001', 'forbidden_role', '工厂不能放行备货单');
reset role;
select is((select status::text from sub_orders where id = pg_temp.id('f-sub')), 'shipped_to_warehouse', '发货后备货单为 shipped_to_warehouse');
select is((select expected_arrival_date from sub_orders where id = pg_temp.id('f-sub')), current_date + 10, '预计到仓日期已记录');

-- =====================================================================
-- 二、仓库收货验收与放行（8.2 仓库端、9.4）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select throws_ok($$select fn_wh_release(pg_temp.id('f-sub'))$$, 'P0001', 'sub_order_state_invalid', '未收货的备货单不能放行');
select throws_ok($$select fn_wh_receive(pg_temp.id('f-sub'), 2, 10, 0.5, '{}'::text[], 'pass', null)$$,
  'P0001', 'photos_required', '收货必须至少一张照片');
select throws_ok($$select fn_wh_receive(pg_temp.id('f-sub'), 2, 0, 0.5, array['p1.jpg'], 'pass', null)$$,
  'P0001', 'measure_required', '收货必须填写重量与体积');
select lives_ok($$select fn_wh_receive(pg_temp.id('f-sub'), 2, 10, 0.5, array['p1.jpg'], 'pass', null)$$, '仓库验收合格');
select lives_ok($$select fn_wh_release(pg_temp.id('f-sub'))$$, '全款已确认，仓库放行成功');
select lives_ok($$select pg_temp.remember('b1', fn_wh_create_batch('sea_lcl', 'VN', 'CN-1', 'BL-1', current_date, current_date + 30))$$, '仓库建出货批次');
select lives_ok($$select fn_wh_add_to_batch(pg_temp.id('f-sub'), pg_temp.id('b1'))$$, '备货单拼入批次');
reset role;
select is((select status::text from sub_orders where id = pg_temp.id('f-sub')), 'batched', '拼货后备货单为 batched');
select is((select amount_cny from settlements where sub_order_id = pg_temp.id('f-sub')), 1775::numeric, '合格收货后生成工厂应付：50 × 35.5（8.2）');
select is((select status::text from settlements where sub_order_id = pg_temp.id('f-sub')), 'payable', '应付记录状态为 payable');
select pg_temp.remember('pa', (select id from parcels where batch_id = pg_temp.id('b1')));
select is((select count(*)::int from parcels where batch_id = pg_temp.id('b1')), 1, '同一订单在同一批次共用一个包裹');

-- 放行只能发生一次：再次放行应失败（已是 ready_for_batch 之后的状态）
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select throws_ok($$select fn_wh_release(pg_temp.id('f-sub'))$$, 'P0001', 'sub_order_state_invalid', '已放行的备货单不能重复放行');
reset role;

-- 拼货的国家必须与批次目的国一致
select pg_temp.paid_full_order(50, 'g');
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select lives_ok($$select fn_factory_accept(pg_temp.id('g-sub'))$$, '第二笔：工厂接单');
select lives_ok($$select fn_factory_start(pg_temp.id('g-sub'))$$, '第二笔：开始生产');
select lives_ok($$select fn_factory_ship(pg_temp.id('g-sub'), 'DHL', 'TRK-G', current_date + 6)$$, '第二笔：发货');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select lives_ok($$select fn_wh_receive(pg_temp.id('g-sub'), 1, 5, 0.1, array['g.jpg'], 'pass', null)$$, '第二笔备货单验收合格');
select lives_ok($$select fn_wh_release(pg_temp.id('g-sub'))$$, '第二笔备货单放行');
select lives_ok($$select pg_temp.remember('b2', fn_wh_create_batch('sea_lcl', 'ID', 'CN-2', 'BL-2', current_date, current_date + 30))$$, '建印尼目的批次');
select throws_ok($$select fn_wh_add_to_batch(pg_temp.id('g-sub'), pg_temp.id('b2'))$$, 'P0001', 'batch_country_mismatch', '目的国不同的备货单不能拼入同一批次');
reset role;

-- =====================================================================
-- 三、GPS 绑定与批次推进（13.2、13.6、8.3、E20）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select throws_ok($$select fn_wh_bind_gps(pg_temp.id('pa'), 'MOCK-T1', null)$$, 'P0001', 'photo_required', 'GPS 绑定必须上传贴片照片');
select throws_ok($$select fn_wh_bind_gps(pg_temp.id('pa'), 'MOCK-XX', 'gps.jpg')$$, 'P0001', 'gps_tag_unknown', '未知贴片编号被拒绝');
select lives_ok($$select fn_wh_bind_gps(pg_temp.id('pa'), 'MOCK-T1', 'gps.jpg')$$, '绑定贴片成功');
select throws_ok($$select fn_wh_bind_gps(pg_temp.id('pa'), 'MOCK-T2', 'gps.jpg')$$, 'P0001', 'parcel_already_bound', '同一包裹不能二次绑定（13.7 第 2 条）');
select throws_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'in_transit')$$, 'P0001', 'batch_transition_invalid', '批次不能跳过报关直接发运');
select lives_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'export_customs')$$, '批次进入出口报关（自动登记待报关）');
select throws_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'in_transit')$$, 'P0001', 'customs_not_released', '未放行不能进入在途');
select throws_ok($$select fn_wh_customs_event(pg_temp.id('b1'), 'released', now(), null)$$, 'P0001', 'customs_order_invalid', '未报关不能登记已放行');
select lives_ok($$select fn_wh_customs_event(pg_temp.id('b1'), 'exported', now(), 'HQ-EXP-1')$$, '登记已报关');
select lives_ok($$select fn_wh_customs_event(pg_temp.id('b1'), 'released', now(), null)$$, '登记已放行');
select throws_ok($$select fn_wh_customs_event(pg_temp.id('b1'), 'released', now(), null)$$, 'P0001', 'customs_node_exists', '同一节点不能重复登记（13.6 unique）');
select lives_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'in_transit')$$, '放行后批次进入在途');
reset role;
select is((select status::text from shipment_batches where id = pg_temp.id('b1')), 'in_transit', '批次为 in_transit');
select is((select status::text from orders where id = pg_temp.id('f-order')), 'shipped', '备货单全部拼货且批次在途后订单为 shipped（8.3）');
select is((select status::text from parcels where id = pg_temp.id('pa')), 'gps_attached', '包裹为 gps_attached');
select is((select status::text from gps_tags where tag_code = 'MOCK-T1'), 'bound', '贴片为 bound');

-- 客户在批次进入在途后才能看到包裹与报关节点（13.4、13.6）
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select is((select count(*)::int from parcels), 1, '客户：批次在途后可见本人包裹');
select is((select count(*)::int from customs_events), 3, '客户：可见本批次报关节点（pending、exported、released）');
reset role;

select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select throws_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'delivered')$$, 'P0001', 'batch_transition_invalid', '在途批次不能直接签收');
select lives_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'dest_customs')$$, '批次进入目的港清关（自动登记）');
select throws_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'delivered')$$, 'P0001', 'customs_not_cleared', '未清关不能签收');
select lives_ok($$select fn_wh_customs_event(pg_temp.id('b1'), 'cleared', now(), null)$$, '登记已清关');
select lives_ok($$select fn_wh_advance_batch(pg_temp.id('b1'), 'delivered')$$, '批次签收');
reset role;
select is((select status::text from parcels where id = pg_temp.id('pa')), 'delivered', '包裹随批次置为 delivered');
select is((select status::text from orders where id = pg_temp.id('f-order')), 'delivered', '订单全部包裹送达后为 delivered');

-- =====================================================================
-- 四、定金订单：尾款确认后自动放行（8.2 系统内部放行）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('d-order', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'deposit30',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户：定金订单下单');
reset role;
select pg_temp.remember('d-dep', (select id from payments where order_id = pg_temp.id('d-order') and kind = 'deposit'));
select pg_temp.remember('d-bal', (select id from payments where order_id = pg_temp.id('d-order') and kind = 'balance'));

select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select fn_submit_payment(pg_temp.id('d-dep'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-fulfil-dep-000000'), 'proof-hash-fulfil-dep-000000', 1000000, null, null)$$, '客户：提交定金凭证');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select lives_ok($$select fn_review_payment(pg_temp.id('d-dep'), 'approve',
  (select amount_local from payments where id = pg_temp.id('d-dep')))$$, '财务：确认定金');
reset role;
select pg_temp.remember('d-sub', (select sub_order_id from sub_order_links where order_id = pg_temp.id('d-order')));

select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select lives_ok($$select fn_factory_accept(pg_temp.id('d-sub'))$$, '工厂：定金后接单');
select lives_ok($$select fn_factory_start(pg_temp.id('d-sub'))$$, '工厂：开始生产');
select lives_ok($$select fn_factory_ship(pg_temp.id('d-sub'), 'DHL', 'TRK-D', current_date + 5)$$, '工厂：发货');
reset role;

select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select lives_ok($$select fn_wh_receive(pg_temp.id('d-sub'), 1, 5, 0.1, array['d.jpg'], 'pass', null)$$, '仓库：定金订单验收合格');
select throws_ok($$select fn_wh_release(pg_temp.id('d-sub'))$$, 'P0001', 'balance_not_confirmed', '尾款未确认时仓库不能放行（16.2 定金主流程）');
reset role;
select is((select status::text from sub_orders where id = pg_temp.id('d-sub')), 'received', '尾款未确认前备货单保持 received');

select pg_temp.as_user('0000000a-0000-0000-0000-000000000001');
select lives_ok($$select fn_submit_payment(pg_temp.id('d-bal'),
  (select id from payment_accounts where country_code = 'VN' and is_active limit 1),
  pg_temp.proof('proof-hash-fulfil-bal-000000'), 'proof-hash-fulfil-bal-000000', 1000000, null, null)$$, '客户：提交尾款凭证');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000006');
select lives_ok($$select fn_review_payment(pg_temp.id('d-bal'), 'approve',
  (select amount_local from payments where id = pg_temp.id('d-bal')))$$, '财务：确认尾款');
reset role;
select is((select status::text from sub_orders where id = pg_temp.id('d-sub')), 'ready_for_batch', '尾款确认后备货单自动放行为 ready_for_batch（8.2 系统放行）');

-- =====================================================================
-- 五、产品提交与审核（7.4、T07A、T17A）
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select throws_ok($$select fn_factory_submit_product(null, 'curtain', '{"en":"No Chinese"}'::jsonb, '{}'::jsonb, null,
  '[{"sku_code":"NEW-0","moq":10,"factory_price_cny":20}]'::jsonb)$$, 'P0001', 'name_zh_required', '产品名称必须有中文（7.4 第 1 条）');
select lives_ok($$select pg_temp.remember('np', fn_factory_submit_product(null, 'curtain', '{"zh":"新品遮光布"}'::jsonb, '{}'::jsonb, null,
  '[{"sku_code":"NEW-1","moq":10,"factory_price_cny":20,"unit":"meter","width_cm":280,"weight_gsm":300}]'::jsonb))$$, '工厂提交新产品');
select throws_ok($$select fn_admin_publish_product(pg_temp.id('np'), 'publish')$$, 'P0001', 'forbidden_role', '工厂不能自行发布产品（7.4）');
reset role;
select is((select status from products where id = pg_temp.id('np')), 'pending_review', '提交后产品为 pending_review');
select is((select count(*)::int from v_public_skus where sku_code = 'NEW-1'), 0, '未发布的产品不出现在公开视图');

select pg_temp.as_user('0000000a-0000-0000-0000-00000000000a');
select lives_ok($$select fn_admin_publish_product(pg_temp.id('np'), 'publish')$$, '管理员发布产品');
select throws_ok($$select fn_admin_publish_product(pg_temp.id('np'), 'publish')$$, 'P0001', 'product_state_invalid', '已发布产品不能再次发布');
reset role;
select is((select status from products where id = pg_temp.id('np')), 'published', '发布后产品为 published');
select ok((select sell_price_usd from sku_prices where sku_id = (select id from skus where sku_code = 'NEW-1')) > 0, '发布时重算售价（T08）');

select pg_temp.as_anon();
select is((select count(*)::int from v_public_skus where sku_code = 'NEW-1'), 1, '发布后匿名访客可见公开含税价');
reset role;

select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select lives_ok($$select fn_factory_submit_profile('{"zh":"新厂名"}'::jsonb, '{"zh":"简介"}'::jsonb, '{}'::jsonb, '[]'::jsonb, null)$$, '工厂提交资料');
reset role;
select is((select profile_status from factories where id = '00000000-0000-0000-0000-00000000f001'), 'pending_review', '资料提交后为 pending_review');
select is((select name->>'zh' from factories where id = '00000000-0000-0000-0000-00000000f001'), '测试面料厂', '审核前公开名称不变');

select pg_temp.as_user('0000000a-0000-0000-0000-00000000000a');
select lives_ok($$select fn_admin_review_profile('00000000-0000-0000-0000-00000000f001', true, null)$$, '管理员通过厂家资料');
reset role;
select is((select name->>'zh' from factories where id = '00000000-0000-0000-0000-00000000f001'), '新厂名', '通过后公开名称更新');
select is((select profile_status from factories where id = '00000000-0000-0000-0000-00000000f001'), 'approved', '审核后状态为 approved');

-- =====================================================================
-- 六、角色边界
-- =====================================================================
select pg_temp.as_user('0000000a-0000-0000-0000-000000000005');
select throws_ok($$select fn_factory_accept(pg_temp.id('f-sub'))$$, 'P0001', 'forbidden_role', '仓库不能代工厂接单');
reset role;
select pg_temp.as_user('0000000a-0000-0000-0000-000000000003');
select throws_ok($$select fn_admin_review_profile('00000000-0000-0000-0000-00000000f001', true, null)$$, 'P0001', 'forbidden_role', '工厂不能审核资料');
reset role;

select * from finish();
rollback;
