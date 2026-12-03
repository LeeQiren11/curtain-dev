-- Task 1: new assertions only. Fixtures and all writes are rolled back.
begin;
-- 0016 起首付凭证须在客服审核通过后才能提交（fn_payments_require_cs_review）。
-- 本文件验证的是审核之后的付款/履约规则，这里让本事务内新建订单默认视为已审核；
-- 审核闸门本身由 070_cs_review.test.sql 覆盖。事务结束回滚，不影响其他文件。
alter table orders alter column cs_review set default 'approved';
set local search_path to extensions, public;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data)
select ('10000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
       'permission-fixture-' || n || '@example.invalid', '{"locale":"en"}'::jsonb
from generate_series(1,4) n;
update profiles set role = case right(id::text,1)
  when '1' then 'finance'::user_role when '2' then 'admin'::user_role
  when '3' then 'warehouse'::user_role else 'factory'::user_role end,
  is_active = false
where id::text like '10000000-0000-4000-8000-%';

-- An existing unpaid order ensures cancel cannot pass merely because no row exists.
insert into orders(id,order_no,customer_id,country_code,display_currency,fx_usd_to_local,total_usd,plan,consignee)
values ('20000000-0000-4000-8000-000000000002','PERMISSION-CANCEL',
 '10000000-0000-4000-8000-000000000001','VN','VND',25000,100,'full','{"name":"fixture","phone":"fixture","address":"fixture"}');

-- The disabled identities retain a valid UID: rejection must be a role failure,
-- not a missing object, invalid input or accidental NULL-branch success.
create temp table permission_rpc_cases (name text, statement text);
insert into permission_rpc_cases values
 ('create_order', $$select fn_create_order('[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]','VN','full','{"name":"fixture","phone":"fixture","address":"fixture"}')$$),
 ('cancel_order', $$select fn_cancel_order('20000000-0000-4000-8000-000000000002')$$),
 ('submit_product', $$select fn_factory_submit_product(null,'curtain','{"zh":"fixture"}',null,null,'[]')$$),
 ('submit_profile', $$select fn_factory_submit_profile('{"zh":"fixture"}',null,null,null,null)$$),
 ('review', $$select fn_review_payment('00000000-0000-4000-8000-000000000099','approve',100)$$),
 ('submit', $$select fn_submit_payment('00000000-0000-4000-8000-000000000099',null,'fixture','fixture-hash-123456789',null,null,null)$$),
 ('accept', $$select fn_factory_accept('00000000-0000-4000-8000-000000000099')$$),
 ('start', $$select fn_factory_start('00000000-0000-4000-8000-000000000099')$$),
 ('ship', $$select fn_factory_ship('00000000-0000-4000-8000-000000000099','fixture','fixture',current_date+1)$$),
 ('receive', $$select fn_wh_receive('00000000-0000-4000-8000-000000000099',1,1,1,array['fixture'],'pass',null)$$),
 ('release', $$select fn_wh_release('00000000-0000-4000-8000-000000000099')$$),
 ('create_batch', $$select fn_wh_create_batch('fixture','sea_lcl',null,'VN',current_date,current_date+1)$$),
 ('add_to_batch', $$select fn_wh_add_to_batch('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000098')$$),
 ('gps', $$select fn_wh_bind_gps('00000000-0000-4000-8000-000000000099','fixture','fixture')$$),
 ('customs', $$select fn_wh_customs_event('00000000-0000-4000-8000-000000000099','exported',now(),null)$$),
 ('advance', $$select fn_wh_advance_batch('00000000-0000-4000-8000-000000000099','in_transit')$$),
 ('publish', $$select fn_admin_publish_product('00000000-0000-4000-8000-000000000099','publish')$$),
 ('review_profile', $$select fn_admin_review_profile('00000000-0000-4000-8000-000000000099',true)$$);
grant select on permission_rpc_cases to authenticated;

select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled finance: ' || name) from permission_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled admin: ' || name) from permission_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled warehouse: ' || name) from permission_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled factory: ' || name) from permission_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','',true);

-- All four disabled roles must be denied the projection too.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select case when to_regclass('public.v_warehouse_sub_order_items') is not null then is_empty('select * from v_warehouse_sub_order_items','disabled finance cannot read projection') else fail('projection absent for disabled finance test') end;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
set local role authenticated;
select case when to_regclass('public.v_warehouse_sub_order_items') is not null then is_empty('select * from v_warehouse_sub_order_items','disabled admin cannot read projection') else fail('projection absent for disabled admin test') end;
reset role;
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000004',true);
set local role authenticated;
select case when to_regclass('public.v_warehouse_sub_order_items') is not null then is_empty('select * from v_warehouse_sub_order_items','disabled factory cannot read projection') else fail('projection absent for disabled factory test') end;
reset role;
select set_config('request.jwt.claim.sub','',true);

-- At least one item must exist so an empty fixture cannot hide the leak.
insert into sub_orders(id,ref_no,factory_id,warehouse_id,status)
select '20000000-0000-4000-8000-000000000001','PERMISSION-TEST',
       '00000000-0000-0000-0000-00000000f001',id,'dispatched'
from warehouses order by code limit 1;
insert into sub_order_items(sub_order_id,sku_id,qty,factory_price_cny)
values ('20000000-0000-4000-8000-000000000001','00000000-0000-0000-0000-0000000c0001',50,35.5);
update profiles set is_active=true,role='warehouse' where id='10000000-0000-4000-8000-000000000003';
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',true);
set local role authenticated;
select is_empty('select factory_price_cny from sub_order_items','warehouse cannot read cost via base table');
select lives_ok('select sku_id,qty from v_warehouse_sub_order_items','warehouse safe projection exists');
select case when to_regclass('public.v_warehouse_sub_order_items') is not null then
  results_eq($$select qty from v_warehouse_sub_order_items where sub_order_id='20000000-0000-4000-8000-000000000001'$$,
             $$values (50::numeric)$$,'warehouse can read fixture quantities without prices')
  else fail('warehouse safe projection is missing') end;
select set_config('request.jwt.claim.sub','',true);

-- Schema assertion prevents later expansion of the projection to sensitive data.
select case when to_regclass('public.v_warehouse_sub_order_items') is not null then
  is((select string_agg(column_name::text,',' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='v_warehouse_sub_order_items'),
     'id,sub_order_id,sku_id,qty'::text,'safe projection has exactly four approved logistics fields')
  else fail('safe projection schema missing') end;
select ok(not has_function_privilege('authenticated','fn_factory_transition(uuid,text,text)','execute'),'internal transition remains inaccessible');
select ok(not has_function_privilege('authenticated','fn_dispatch_order(uuid)','execute'),'internal dispatch remains inaccessible');
select ok(not has_function_privilege('authenticated','fn_expire_unpaid_orders()','execute'),'cron RPC remains inaccessible to clients');
select * from finish();
rollback;
