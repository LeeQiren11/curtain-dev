-- =====================================================================
-- 070_cs_review.test.sql  客服审核订单与收款信息（0016）
-- 覆盖：新订单默认待审核；首付凭证在审核前被拒；客服按国家可见与审核；
--       收款账户校验（占位、跨国）；通过后生成收款信息；驳回须填原因并取消订单；
--       工厂、仓库、财务、客户不能审核；超时取消只计已审核订单；内容表公开只读、仅 admin 可写。
-- 运行：supabase test db（或 supabase/scripts/verify-local.sh）
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(26);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000070-0000-0000-0000-000000000001', 'c70@t',  '{"locale":"vi"}'),
  ('00000070-0000-0000-0000-000000000002', 'csvn@t', '{"locale":"vi"}'),
  ('00000070-0000-0000-0000-000000000003', 'csid@t', '{"locale":"id"}'),
  ('00000070-0000-0000-0000-000000000004', 'fin@t',  '{"locale":"zh"}'),
  ('00000070-0000-0000-0000-000000000005', 'wh@t',   '{"locale":"zh"}'),
  ('00000070-0000-0000-0000-000000000006', 'adm@t',  '{"locale":"zh"}');
update profiles set role = 'customer', country_code = 'VN' where id = '00000070-0000-0000-0000-000000000001';
update profiles set role = 'cs', agent_countries = '{VN}' where id = '00000070-0000-0000-0000-000000000002';
update profiles set role = 'cs', agent_countries = '{ID}' where id = '00000070-0000-0000-0000-000000000003';
update profiles set role = 'finance' where id = '00000070-0000-0000-0000-000000000004';
update profiles set role = 'warehouse' where id = '00000070-0000-0000-0000-000000000005';
update profiles set role = 'admin' where id = '00000070-0000-0000-0000-000000000006';

insert into payment_accounts (id, country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('00000070-0000-0000-0000-0000000000a1', 'VN', 'bank', '{"en":"XTransfer VN"}', 'Veluno Collection', '8801234567', 'USD', '{"provider":"xtransfer","bank_name":"Test Bank"}', true),
  ('00000070-0000-0000-0000-0000000000a2', 'ID', 'bank', '{"en":"XTransfer ID"}', 'Veluno Collection', '8807654321', 'USD', '{"provider":"xtransfer"}', true),
  ('00000070-0000-0000-0000-0000000000a3', 'VN', 'bank', '{"en":"Placeholder"}', 'PLACEHOLDER', '000000000', 'VND', '{}', true);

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

-- ---------- 下单 ----------
select pg_temp.as_user('00000070-0000-0000-0000-000000000001');
select lives_ok($$select pg_temp.remember('o1', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户下单成功');
select lives_ok($$select pg_temp.remember('o2', fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'deposit30',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb))$$, '客户下第二单成功');
reset role;

select is((select cs_review from orders where id = pg_temp.id('o1')), 'pending', '新订单默认待客服审核');
select throws_ok($$update payments set status = 'submitted' where order_id = pg_temp.id('o1') and kind = 'full'$$,
  'P0001', 'order_not_reviewed', '审核前首付款单不能变为 submitted（触发器闸门）');

-- ---------- 可见性 ----------
select pg_temp.as_user('00000070-0000-0000-0000-000000000002');
select is((select count(*)::int from orders where id = pg_temp.id('o1')), 1, '客服VN：可见本国待审核订单');
select is_empty('select * from payments', '客服VN：付款单仍不可见');
reset role;
select pg_temp.as_user('00000070-0000-0000-0000-000000000003');
select is((select count(*)::int from orders where id = pg_temp.id('o1')), 0, '客服ID：看不到越南订单');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000070-0000-0000-0000-0000000000a1')$$,
  'P0001', 'order_not_found', '客服ID：不能审核越南订单');
reset role;

-- ---------- 角色限制 ----------
select pg_temp.as_user('00000070-0000-0000-0000-000000000001');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000070-0000-0000-0000-0000000000a1')$$,
  'P0001', 'forbidden_role', '客户不能审核');
reset role;
select pg_temp.as_user('00000070-0000-0000-0000-000000000004');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000070-0000-0000-0000-0000000000a1')$$,
  'P0001', 'forbidden_role', '财务不能审核');
reset role;
select pg_temp.as_user('00000070-0000-0000-0000-000000000005');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000070-0000-0000-0000-0000000000a1')$$,
  'P0001', 'forbidden_role', '仓库不能审核');
reset role;

-- ---------- 审核通过 ----------
select pg_temp.as_user('00000070-0000-0000-0000-000000000002');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', null)$$, 'P0001', 'account_required', '通过必须选收款账户');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000070-0000-0000-0000-0000000000a3')$$, 'P0001', 'account_invalid', '占位账户不能用于收款');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000070-0000-0000-0000-0000000000a2')$$, 'P0001', 'account_invalid', '其他国家的账户不能用于该订单');
select lives_ok($$select fn_cs_review_order(pg_temp.id('o1'), 'approve', '00000070-0000-0000-0000-0000000000a1', '{"mode":"manual"}'::jsonb)$$, '客服VN审核通过');
reset role;

select is((select cs_review from orders where id = pg_temp.id('o1')), 'approved', '订单变为已审核');
select is((select payment_instructions->>'provider' from orders where id = pg_temp.id('o1')), 'xtransfer', '收款信息记录 XTransfer 渠道');
select is((select payment_instructions->>'order_no' from orders where id = pg_temp.id('o1')),
          (select order_no from orders where id = pg_temp.id('o1')), '收款信息带同一订单号');
select is((select (payment_instructions->'payments'->0->>'reference_code') from orders where id = pg_temp.id('o1')),
          (select reference_code from payments where order_id = pg_temp.id('o1') and kind = 'full'), '收款信息的付款备注码取自付款单');
select lives_ok($$update payments set status = 'submitted' where order_id = pg_temp.id('o1') and kind = 'full'$$,
  '审核后首付款单可以提交（闸门放行）');

-- ---------- 驳回 ----------
select pg_temp.as_user('00000070-0000-0000-0000-000000000002');
select throws_ok($$select fn_cs_review_order(pg_temp.id('o2'), 'reject', null, null, '  ')$$, 'P0001', 'note_required', '驳回必须填原因');
select lives_ok($$select fn_cs_review_order(pg_temp.id('o2'), 'reject', null, null, '规格缺货')$$, '客服驳回订单');
reset role;
select is((select status::text || '/' || cancel_reason from orders where id = pg_temp.id('o2')), 'cancelled/cs_rejected', '驳回后订单取消，原因 cs_rejected');

-- ---------- 超时取消只计已审核 ----------
update payments set status = 'pending' where order_id = pg_temp.id('o1');
update orders set cs_reviewed_at = now() - interval '1000 hours' where id = pg_temp.id('o1');
select is(fn_expire_unpaid_orders(), 1, '审核通过超时未付的订单被取消');

-- ---------- 内容表权限 ----------
set local role anon;
select ok((select count(*) from cms_items where kind = 'office') >= 4, '访客可读启用中的办公室条目');
reset role;
select pg_temp.as_user('00000070-0000-0000-0000-000000000002');
update site_pages set summary = '{}' where slug = 'about';
reset role;
select isnt((select summary from site_pages where slug = 'about'), '{}'::jsonb, '客服不能修改网站内容（RLS 拦截更新）');

select * from finish();
rollback;
