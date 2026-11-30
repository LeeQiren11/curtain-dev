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
select plan(2);
update profiles set role='warehouse', is_active=true
where id='52000000-0000-4000-8000-000000000003';
insert into sub_orders(id,ref_no,factory_id,warehouse_id,status)
select '52000000-0000-4000-8000-000000000201','DISABLED-RPC-WAREHOUSE',
       '00000000-0000-0000-0000-00000000f001',id,'dispatched'
from warehouses order by code limit 1;
insert into sub_order_items(sub_order_id,sku_id,qty,factory_price_cny)
values ('52000000-0000-4000-8000-000000000201','00000000-0000-0000-0000-0000000c0001',50,35.5);
-- This INVOKER helper does not elevate privileges. Only SELECT permission
-- denial is accepted as an alternative to zero visible rows; other errors abort.
create function pg_temp.warehouse_cost_is_hidden() returns boolean
language plpgsql security invoker as $body$
declare n bigint;
begin
 select count(*) into n from public.sub_order_items
 where sub_order_id='52000000-0000-4000-8000-000000000201'
 and factory_price_cny is not null;
 return n=0;
exception when insufficient_privilege then return true;
end $body$;
grant execute on function pg_temp.warehouse_cost_is_hidden() to authenticated;
insert into pg_temp.batch_results select is(
 (select count(*)::int from public.sub_order_items
 where sub_order_id='52000000-0000-4000-8000-000000000201' and factory_price_cny=35.5),
 1,'fixture contains a non-null cost before role switch');
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000003',true);
set local role authenticated;
insert into pg_temp.batch_results select ok(pg_temp.warehouse_cost_is_hidden(),
 'warehouse direct cost SELECT denied or no cost rows visible');
reset role;
insert into pg_temp.batch_results select * from finish();
select string_agg(line,E'\n') as complete_test_output from pg_temp.batch_results;
rollback;
