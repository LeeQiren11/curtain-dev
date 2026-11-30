-- Run THIS WHOLE FILE in a new query, only in confirmed curtain-dev.
-- This is a test, not a migration. Never run on staging/prod.
-- Never select just the middle statements. On any SQL error STOP and report it.
begin;
set local search_path to pg_temp, extensions, public;
do $guard$
begin
 if exists(select 1 from auth.users where id::text like '52000000-0000-4000-8000-%')
 or exists(select 1 from public.orders where id='52000000-0000-4000-8000-000000000101')
 or exists(select 1 from public.sub_orders where id='52000000-0000-4000-8000-000000000201') then
   raise exception 'STOP: test fixtures already exist; report counts, do not delete or retry';
 end if;
end $guard$;
insert into auth.users (id, email, raw_user_meta_data)
select ('52000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
       'disabled-rpc-' || n || '@example.invalid', '{"locale":"en"}'::jsonb
from generate_series(1,4) n;
update profiles set role = case right(id::text,1)
  when '1' then 'finance'::user_role
  when '2' then 'admin'::user_role
  when '3' then 'warehouse'::user_role
  else 'factory'::user_role end,
  is_active = false
where id::text like '52000000-0000-4000-8000-%';

-- Existing rows make the calls reach authorization checks rather than fail only
-- because the requested business object is missing.
insert into orders(id,order_no,customer_id,country_code,display_currency,fx_usd_to_local,total_usd,plan,consignee)
values ('52000000-0000-4000-8000-000000000101','DISABLED-RPC-CANCEL',
 '52000000-0000-4000-8000-000000000001','VN','VND',25000,100,'full','{"name":"fixture"}');

create temp table batch_results(line text);
grant select,insert on pg_temp.batch_results to authenticated;
select plan(19);
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000999',true);
set local role authenticated;
insert into pg_temp.batch_results select is(public.auth_role()::text,null::text,'identity has NULL role');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_create_order('[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]','VN','full','{"name":"fixture"}')$rpc$,'P0001','forbidden_role','missing_profile: create_order');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_cancel_order('52000000-0000-4000-8000-000000000101')$rpc$,'P0001','forbidden_role','missing_profile: cancel_order');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_factory_submit_product(null,'curtain','{"zh":"fixture"}',null,null,'[]')$rpc$,'P0001','forbidden_role','missing_profile: submit_product');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_factory_submit_profile('{"zh":"fixture"}',null,null,null,null)$rpc$,'P0001','forbidden_role','missing_profile: submit_profile');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_review_payment('00000000-0000-4000-8000-000000000099','approve',100)$rpc$,'P0001','forbidden_role','missing_profile: review_payment');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_submit_payment('00000000-0000-4000-8000-000000000099',null,'fixture','fixture-hash-123456789',null,null,null)$rpc$,'P0001','forbidden_role','missing_profile: submit_payment');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_factory_accept('00000000-0000-4000-8000-000000000099')$rpc$,'P0001','forbidden_role','missing_profile: factory_accept');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_factory_start('00000000-0000-4000-8000-000000000099')$rpc$,'P0001','forbidden_role','missing_profile: factory_start');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_factory_ship('00000000-0000-4000-8000-000000000099','fixture','fixture',current_date+1)$rpc$,'P0001','forbidden_role','missing_profile: factory_ship');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_wh_receive('00000000-0000-4000-8000-000000000099',1,1,1,array['fixture'],'pass',null)$rpc$,'P0001','forbidden_role','missing_profile: warehouse_receive');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_wh_release('00000000-0000-4000-8000-000000000099')$rpc$,'P0001','forbidden_role','missing_profile: warehouse_release');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_wh_create_batch('fixture','sea_lcl',null,'VN',current_date,current_date+1)$rpc$,'P0001','forbidden_role','missing_profile: warehouse_create_batch');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_wh_add_to_batch('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000098')$rpc$,'P0001','forbidden_role','missing_profile: warehouse_add_to_batch');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_wh_bind_gps('00000000-0000-4000-8000-000000000099','fixture','fixture')$rpc$,'P0001','forbidden_role','missing_profile: warehouse_bind_gps');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_wh_customs_event('00000000-0000-4000-8000-000000000099','exported',now(),null)$rpc$,'P0001','forbidden_role','missing_profile: warehouse_customs_event');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_wh_advance_batch('00000000-0000-4000-8000-000000000099','in_transit')$rpc$,'P0001','forbidden_role','missing_profile: warehouse_advance_batch');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_admin_publish_product('00000000-0000-4000-8000-000000000099','publish')$rpc$,'P0001','forbidden_role','missing_profile: admin_publish_product');
insert into pg_temp.batch_results select throws_ok($rpc$select fn_admin_review_profile('00000000-0000-4000-8000-000000000099',true)$rpc$,'P0001','forbidden_role','missing_profile: admin_review_profile');
reset role;
insert into pg_temp.batch_results select * from finish();
select string_agg(line,E'\n') as complete_test_output from pg_temp.batch_results;
rollback;
