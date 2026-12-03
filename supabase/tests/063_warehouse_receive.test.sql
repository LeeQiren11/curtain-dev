-- =====================================================================
-- 063_warehouse_receive.test.sql  仓库收货 fn_wh_receive 的权限与财务副作用（任务 6 第二个 PR）
-- 只加测试，不改函数。对应审核意见 2.4：
--  - 合格时恰好生成一笔应付款，金额 = Σ 数量 × 出厂价快照；
--  - 不合格不生成应付款；重复收货被拒且应付款仍只有一笔；
--  - 只有活跃的 warehouse 能收货：admin、customer、factory、cs、cs_lead、finance、未登录、停用账号都被拒。
-- 所有夹具与写入在事务内，结束时回滚。
-- =====================================================================
begin;
-- 0016 起首付凭证须在客服审核通过后才能提交（fn_payments_require_cs_review）。
-- 本文件验证的是审核之后的付款/履约规则，这里让本事务内新建订单默认视为已审核；
-- 审核闸门本身由 070_cs_review.test.sql 覆盖。事务结束回滚，不影响其他文件。
alter table orders alter column cs_review set default 'approved';
set local search_path to extensions, public;

select plan(35);

-- ---------- 夹具 ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('0000063a-0000-4000-8000-000000000001', 'r-cust@t', '{"locale":"vi"}'),
  ('0000063a-0000-4000-8000-000000000002', 'r-fac@t',  '{"locale":"zh"}'),
  ('0000063a-0000-4000-8000-000000000003', 'r-wh@t',   '{"locale":"zh"}'),
  ('0000063a-0000-4000-8000-000000000004', 'r-fin@t',  '{"locale":"zh"}'),
  ('0000063a-0000-4000-8000-000000000005', 'r-adm@t',  '{"locale":"zh"}'),
  ('0000063a-0000-4000-8000-000000000006', 'r-cs@t',   '{"locale":"zh"}'),
  ('0000063a-0000-4000-8000-000000000007', 'r-csl@t',  '{"locale":"zh"}'),
  ('0000063a-0000-4000-8000-000000000008', 'r-wh2@t',  '{"locale":"zh"}');
update profiles set role = 'customer', country_code = 'VN' where id = '0000063a-0000-4000-8000-000000000001';
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '0000063a-0000-4000-8000-000000000002';
update profiles set role = 'warehouse' where id = '0000063a-0000-4000-8000-000000000003';
update profiles set role = 'finance' where id = '0000063a-0000-4000-8000-000000000004';
update profiles set role = 'admin' where id = '0000063a-0000-4000-8000-000000000005';
update profiles set role = 'cs', country_code = 'VN' where id = '0000063a-0000-4000-8000-000000000006';
update profiles set role = 'cs_lead' where id = '0000063a-0000-4000-8000-000000000007';
update profiles set role = 'warehouse', is_active = false where id = '0000063a-0000-4000-8000-000000000008';

-- 收款账户闸门（0013）：下单需一条合格银行账户。
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('VN', 'bank', '{"en":"Fixture bank","vi":"Fixture bank","zh":"测试银行"}', 'Veluno Test Account', '1900123456789', 'VND', '{"bank":"TestBank"}', true);

create temp table t_ids (k text primary key, v uuid);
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

-- 以所有者身份把一笔全款订单推进到"已发往仓库"（下单 → 付款审核 → 工厂接单、生产、发货）。
create or replace function pg_temp.shipped_sub_order(p_qty numeric, p_key text) returns void
language plpgsql security definer set search_path = pg_temp, public as $$
declare
  v_order uuid;
  v_pay uuid;
  v_acc uuid;
  v_sub uuid;
  v_proof text;
begin
  perform set_config('request.jwt.claim.sub', '0000063a-0000-4000-8000-000000000001', true);
  v_order := fn_create_order(jsonb_build_array(jsonb_build_object('sku_id', '00000000-0000-0000-0000-0000000c0001', 'qty', p_qty)),
                             'VN', 'full', '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb);
  select id into v_pay from payments where order_id = v_order;
  select id into v_acc from payment_accounts where country_code = 'VN' and is_active limit 1;
  v_proof := '0000063a-0000-4000-8000-000000000001/' || to_char(now(), 'YYYY-MM') || '/proof-hash-receive-' || p_key || '-000000.jpg';
  insert into storage.objects (bucket_id, name) values ('payment-proofs', v_proof) on conflict do nothing;
  perform fn_submit_payment(v_pay, v_acc, v_proof, 'proof-hash-receive-' || p_key || '-000000', 1000000, null, null);
  perform set_config('request.jwt.claim.sub', '0000063a-0000-4000-8000-000000000004', true);
  perform fn_review_payment(v_pay, 'approve', (select amount_local from payments where id = v_pay));
  select sub_order_id into v_sub from sub_order_links where order_id = v_order;
  perform set_config('request.jwt.claim.sub', '0000063a-0000-4000-8000-000000000002', true);
  perform fn_factory_accept(v_sub);
  perform fn_factory_start(v_sub);
  perform fn_factory_ship(v_sub, 'DHL', 'TRK-' || p_key, current_date + 5);
  perform set_config('request.jwt.claim.sub', '', true);
  insert into t_ids values (p_key, v_sub) on conflict (k) do update set v = excluded.v;
end $$;

select pg_temp.shipped_sub_order(50, 'pass');
select pg_temp.shipped_sub_order(60, 'fail');
select pg_temp.shipped_sub_order(80, 'role');

select is((select count(*)::int from sub_orders where id in (pg_temp.id('pass'), pg_temp.id('fail'), pg_temp.id('role'))
           and status = 'shipped_to_warehouse'), 3, '夹具：三张备货单都处于已发往仓库');
select is((select count(*)::int from settlements where sub_order_id in (pg_temp.id('pass'), pg_temp.id('fail'), pg_temp.id('role'))),
          0, '夹具：收货前没有任何应付款');

-- 让角色用例能读到备货单编号
grant select on t_ids to authenticated;

-- =====================================================================
-- 一、非仓库角色一律被拒（forbidden_role），备货单状态不变
-- =====================================================================
select pg_temp.as_user('0000063a-0000-4000-8000-000000000005');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '管理员不能收货（fn_wh_receive 只允许仓库）');
reset role;
select pg_temp.as_user('0000063a-0000-4000-8000-000000000001');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '客户不能收货');
reset role;
select pg_temp.as_user('0000063a-0000-4000-8000-000000000002');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '工厂不能给自己的备货单收货');
reset role;
select pg_temp.as_user('0000063a-0000-4000-8000-000000000006');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '客服不能收货');
reset role;
select pg_temp.as_user('0000063a-0000-4000-8000-000000000007');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '客服主管不能收货');
reset role;
select pg_temp.as_user('0000063a-0000-4000-8000-000000000004');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '财务不能收货');
reset role;
select pg_temp.as_user('0000063a-0000-4000-8000-000000000008');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '停用的仓库账号不能收货');
reset role;

-- 已登录但没有 uid（jwt 里没有 sub）：auth_role() 为空，被拒
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'forbidden_role', '没有用户身份时不能收货');
reset role;

-- 匿名角色没有执行权限
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select throws_ok($$select fn_wh_receive('00000000-0000-4000-8000-000000000099', 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, '42501', null, '未登录（anon）无权执行 fn_wh_receive');
reset role;

select is((select status::text from sub_orders where id = pg_temp.id('role')), 'shipped_to_warehouse', '被拒的调用没有改变备货单状态');
select is((select count(*)::int from warehouse_receipts where sub_order_id = pg_temp.id('role')), 0, '被拒的调用没有留下收货记录');
select is((select count(*)::int from settlements where sub_order_id = pg_temp.id('role')), 0, '被拒的调用没有生成应付款');

-- =====================================================================
-- 二、输入校验（仓库身份）
-- =====================================================================
select pg_temp.as_user('0000063a-0000-4000-8000-000000000003');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, array['x.jpg'], 'ok', null)$$, 'P0001', 'qc_result_invalid', '验收结论只能是 pass 或 fail');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0, array['x.jpg'], 'pass', null)$$, 'P0001', 'measure_required', '体积必须大于 0');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, -1, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'measure_required', '重量必须大于 0');
select throws_ok($$select fn_wh_receive(pg_temp.id('role'), 1, 5, 0.1, null, 'pass', null)$$, 'P0001', 'photos_required', '照片数组为空值时被拒');
select throws_ok($$select fn_wh_receive('00000000-0000-4000-8000-000000000099', 1, 5, 0.1, array['x.jpg'], 'pass', null)$$, 'P0001', 'sub_order_not_found', '不存在的备货单');
reset role;

-- =====================================================================
-- 三、合格：恰好一笔应付款，金额 = Σ 数量 × 出厂价快照
-- =====================================================================
select pg_temp.as_user('0000063a-0000-4000-8000-000000000003');
select lives_ok($$select fn_wh_receive(pg_temp.id('pass'), 3, 42.5, 0.75, array['p1.jpg', 'p2.jpg'], 'pass', null)$$, '仓库验收合格');
select throws_ok($$select fn_wh_receive(pg_temp.id('pass'), 3, 42.5, 0.75, array['p1.jpg'], 'pass', null)$$, 'P0001', 'sub_order_state_invalid', '重复收货（合格后再合格）被拒');
select throws_ok($$select fn_wh_receive(pg_temp.id('pass'), 3, 42.5, 0.75, array['p1.jpg'], 'fail', 'again')$$, 'P0001', 'sub_order_state_invalid', '重复收货（合格后再判不合格）被拒');
reset role;

select is((select status::text from sub_orders where id = pg_temp.id('pass')), 'received', '合格后备货单为 received');
select is((select count(*)::int from settlements where sub_order_id = pg_temp.id('pass')), 1, '合格后恰好一笔应付款（重复收货没有多生成）');
select is((select amount_cny from settlements where sub_order_id = pg_temp.id('pass')),
          (select sum(qty * factory_price_cny) from sub_order_items where sub_order_id = pg_temp.id('pass')),
          '应付金额 = Σ 数量 × 出厂价快照');
select is((select amount_cny from settlements where sub_order_id = pg_temp.id('pass')), 1775.00::numeric, '应付金额与夹具一致（50 × 35.5）');
select is((select status::text from settlements where sub_order_id = pg_temp.id('pass')), 'payable', '应付款状态为 payable');
select is((select factory_id from settlements where sub_order_id = pg_temp.id('pass')),
          '00000000-0000-0000-0000-00000000f001'::uuid, '应付款记在备货单所属工厂');
select is((select count(*)::int from warehouse_receipts where sub_order_id = pg_temp.id('pass')), 1, '只有一条收货记录');
select is((select received_by from warehouse_receipts where sub_order_id = pg_temp.id('pass')),
          '0000063a-0000-4000-8000-000000000003'::uuid, '收货人记录为调用者');
select is((select photos from warehouse_receipts where sub_order_id = pg_temp.id('pass')), array['p1.jpg', 'p2.jpg'], '照片路径原样记录');

-- =====================================================================
-- 四、不合格：不生成应付款
-- =====================================================================
select pg_temp.as_user('0000063a-0000-4000-8000-000000000003');
select lives_ok($$select fn_wh_receive(pg_temp.id('fail'), 1, 8, 0.2, array['f1.jpg'], 'fail', '布面有污渍')$$, '仓库验收不合格');
select throws_ok($$select fn_wh_receive(pg_temp.id('fail'), 1, 8, 0.2, array['f1.jpg'], 'pass', null)$$, 'P0001', 'sub_order_state_invalid', '不合格后不能再改判合格');
reset role;

select is((select status::text from sub_orders where id = pg_temp.id('fail')), 'qc_failed', '不合格后备货单为 qc_failed');
select is((select count(*)::int from settlements where sub_order_id = pg_temp.id('fail')), 0, '不合格不生成应付款');

select * from finish();
rollback;
