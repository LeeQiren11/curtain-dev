-- Task 1a/1b focused regression tests. Run before any new permission migration.
-- All fixtures are transactional and rolled back at the end.
begin;
set local search_path to extensions, public;
select no_plan();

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

create temp table disabled_rpc_cases (name text, statement text);
insert into disabled_rpc_cases values
 ('create_order', $$select fn_create_order('[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]','VN','full','{"name":"fixture"}')$$),
 ('cancel_order', $$select fn_cancel_order('52000000-0000-4000-8000-000000000101')$$),
 ('submit_product', $$select fn_factory_submit_product(null,'curtain','{"zh":"fixture"}',null,null,'[]')$$),
 ('submit_profile', $$select fn_factory_submit_profile('{"zh":"fixture"}',null,null,null,null)$$),
 ('review_payment', $$select fn_review_payment('00000000-0000-4000-8000-000000000099','approve',100)$$),
 ('submit_payment', $$select fn_submit_payment('00000000-0000-4000-8000-000000000099',null,'fixture','fixture-hash-123456789',null,null,null)$$),
 ('factory_accept', $$select fn_factory_accept('00000000-0000-4000-8000-000000000099')$$),
 ('factory_start', $$select fn_factory_start('00000000-0000-4000-8000-000000000099')$$),
 ('factory_ship', $$select fn_factory_ship('00000000-0000-4000-8000-000000000099','fixture','fixture',current_date+1)$$),
 ('warehouse_receive', $$select fn_wh_receive('00000000-0000-4000-8000-000000000099',1,1,1,array['fixture'],'pass',null)$$),
 ('warehouse_release', $$select fn_wh_release('00000000-0000-4000-8000-000000000099')$$),
 ('warehouse_create_batch', $$select fn_wh_create_batch('fixture','sea_lcl',null,'VN',current_date,current_date+1)$$),
 ('warehouse_add_to_batch', $$select fn_wh_add_to_batch('00000000-0000-4000-8000-000000000099','00000000-0000-4000-8000-000000000098')$$),
 ('warehouse_bind_gps', $$select fn_wh_bind_gps('00000000-0000-4000-8000-000000000099','fixture','fixture')$$),
 ('warehouse_customs_event', $$select fn_wh_customs_event('00000000-0000-4000-8000-000000000099','exported',now(),null)$$),
 ('warehouse_advance_batch', $$select fn_wh_advance_batch('00000000-0000-4000-8000-000000000099','in_transit')$$),
 ('admin_publish_product', $$select fn_admin_publish_product('00000000-0000-4000-8000-000000000099','publish')$$),
 ('admin_review_profile', $$select fn_admin_review_profile('00000000-0000-4000-8000-000000000099',true)$$);
grant select on disabled_rpc_cases to authenticated;

-- A disabled profile makes auth_role() return NULL. Each disabled role must
-- fail every client-callable business RPC, not fall through an allow branch.
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000001',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled finance / NULL role: ' || name) from disabled_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000002',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled admin / NULL role: ' || name) from disabled_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000003',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled warehouse / NULL role: ' || name) from disabled_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000004',true);
set local role authenticated;
select throws_ok(statement,'P0001','forbidden_role','disabled factory / NULL role: ' || name) from disabled_rpc_cases;
reset role;

-- Explicit NULL-role identities: valid UID with no profile, and no UID.
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000999',true);
set local role authenticated;
select is(public.auth_role()::text,null::text,'missing profile resolves to NULL role');
select throws_ok(statement,'P0001','forbidden_role','missing profile / NULL role: ' || name) from disabled_rpc_cases;
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role authenticated;
select is(public.auth_role()::text,null::text,'empty UID resolves to NULL role');
select throws_ok(statement,'P0001','forbidden_role','empty UID / NULL role: ' || name) from disabled_rpc_cases;
reset role;

-- 1b: warehouse may use the approved quantity projection, but must not read
-- the base table's factory cost column directly.
update profiles set role='warehouse', is_active=true
where id='52000000-0000-4000-8000-000000000003';
insert into sub_orders(id,ref_no,factory_id,warehouse_id,status)
select '52000000-0000-4000-8000-000000000201','DISABLED-RPC-WAREHOUSE',
       '00000000-0000-0000-0000-00000000f001',id,'dispatched'
from warehouses order by code limit 1;
insert into sub_order_items(sub_order_id,sku_id,qty,factory_price_cny)
values ('52000000-0000-4000-8000-000000000201','00000000-0000-0000-0000-0000000c0001',50,35.5);
select set_config('request.jwt.claim.sub','52000000-0000-4000-8000-000000000003',true);
set local role authenticated;
select is_empty($$select factory_price_cny from sub_order_items where sub_order_id='52000000-0000-4000-8000-000000000201'$$,
  'warehouse cannot directly read sub_order_items.factory_price_cny');
select lives_ok($$select sku_id,qty from v_warehouse_sub_order_items where sub_order_id='52000000-0000-4000-8000-000000000201'$$,
  'warehouse can read approved quantity projection');
reset role;
select * from finish();
rollback;
