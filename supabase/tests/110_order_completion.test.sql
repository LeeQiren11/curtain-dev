-- =====================================================================
-- 110_order_completion.test.sql  0022：确认收货、自动完成、质检返工、超时未审
-- =====================================================================
begin;
set local search_path to extensions, public;
select plan(12);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000110-0000-0000-0000-000000000001', 'cust110@t', '{}'),
  ('00000110-0000-0000-0000-000000000002', 'other110@t', '{}'),
  ('00000110-0000-0000-0000-000000000003', 'fac110@t', '{}');
update profiles set role = 'customer', country_code = 'VN' where id in ('00000110-0000-0000-0000-000000000001', '00000110-0000-0000-0000-000000000002');
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '00000110-0000-0000-0000-000000000003';

insert into orders (id, order_no, customer_id, country_code, display_currency, fx_usd_to_local, total_usd, plan, status, payment_state, consignee) values
  ('00000110-0000-0000-0000-0000000000a1', 'SO-110-1', '00000110-0000-0000-0000-000000000001', 'VN', 'VND', 25000, 100, 'full', 'shipped', 'fully_paid', '{"name":"A"}'),
  ('00000110-0000-0000-0000-0000000000a2', 'SO-110-2', '00000110-0000-0000-0000-000000000001', 'VN', 'VND', 25000, 100, 'full', 'shipped', 'fully_paid', '{"name":"A"}');
insert into sub_orders (id, ref_no, factory_id, warehouse_id, status) values
  ('00000110-0000-0000-0000-0000000000b1', 'FO-110-1', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'batched'),
  ('00000110-0000-0000-0000-0000000000b2', 'FO-110-2', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'qc_failed');
insert into sub_order_links (sub_order_id, order_id) values
  ('00000110-0000-0000-0000-0000000000b1', '00000110-0000-0000-0000-0000000000a1');

update orders set status = 'delivered' where order_no like 'SO-110-%';
select isnt((select delivered_at from orders where order_no = 'SO-110-1'), null, '送达时自动记录 delivered_at');

create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end $$;

select pg_temp.as_user('00000110-0000-0000-0000-000000000002');
select throws_ok($$select fn_customer_confirm_received('00000110-0000-0000-0000-0000000000a1')$$, 'P0001', 'order_not_found', '不能确认别人的订单');
select throws_ok($$select fn_auto_complete_orders()$$, '42501', null, '客户不能调用自动完成');
reset role;

select pg_temp.as_user('00000110-0000-0000-0000-000000000001');
select lives_ok($$select fn_customer_confirm_received('00000110-0000-0000-0000-0000000000a1')$$, '客户确认收货');
select throws_ok($$select fn_customer_confirm_received('00000110-0000-0000-0000-0000000000a1')$$, 'P0001', 'order_state_invalid', '已完成的不能重复确认');
reset role;
select is((select status::text from orders where order_no = 'SO-110-1'), 'completed', '订单已完成');
select is((select status from sub_orders where ref_no = 'FO-110-1'), 'closed', '关联订单都完成后分单关闭');

update orders set delivered_at = now() - interval '30 days' where order_no = 'SO-110-2';
select is(fn_auto_complete_orders(), 1, '送达满天数自动完成');
select is((select status::text from orders where order_no = 'SO-110-2'), 'completed', '自动完成后状态为 completed');

select pg_temp.as_user('00000110-0000-0000-0000-000000000003');
select lives_ok($$select fn_factory_rework('00000110-0000-0000-0000-0000000000b2')$$, '工厂对质检不合格的分单返工');
select throws_ok($$select fn_factory_rework('00000110-0000-0000-0000-0000000000b2')$$, 'P0001', 'sub_order_state_invalid', '非质检不合格状态不能返工');
reset role;
select is((select status from sub_orders where ref_no = 'FO-110-2'), 'in_production', '返工后回到生产中');

select * from finish();
rollback;
