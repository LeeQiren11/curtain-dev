-- Task 1 additional view access matrix. No existing test is changed.
begin;
set local search_path to extensions, public;
select no_plan();

insert into auth.users(id,email,raw_user_meta_data)
select ('30000000-0000-4000-8000-' || lpad(n::text,12,'0'))::uuid,
       'view-role-' || n || '@example.invalid','{"locale":"en"}'::jsonb
from generate_series(1,7) n;
update profiles set role=(array['customer','factory','warehouse','finance','cs','cs_lead','admin']::user_role[])[right(id::text,1)::integer],
 factory_id=case when right(id::text,1)='2' then '00000000-0000-0000-0000-00000000f001'::uuid else null end
where id::text like '30000000-0000-4000-8000-%';

insert into sub_orders(id,ref_no,factory_id,warehouse_id,status)
select '30000000-0000-4000-8000-000000000010','VIEW-MATRIX-TEST',
 '00000000-0000-0000-0000-00000000f001',id,'dispatched'
from warehouses order by code limit 1;
insert into sub_order_items(sub_order_id,sku_id,qty,factory_price_cny)
values ('30000000-0000-4000-8000-000000000010','00000000-0000-0000-0000-0000000c0001',50,35.5);

-- Switch only JWT identity, never grant clients the owner execution identity.
set local role authenticated;
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000001',true);
select is_empty('select * from v_warehouse_sub_order_items','customer: safe view denied');
select is_empty('select * from sub_order_items','customer: base items denied');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000002',true);
select is_empty('select * from v_warehouse_sub_order_items','factory: warehouse view denied');
select results_eq($$select factory_price_cny from sub_order_items where sub_order_id='30000000-0000-4000-8000-000000000010'$$,$$values (35.5::numeric)$$,'factory retains own snapshot');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
select results_eq($$select qty from v_warehouse_sub_order_items where sub_order_id='30000000-0000-4000-8000-000000000010'$$,$$values (50::numeric)$$,'warehouse: safe quantities readable');
select is_empty('select * from sub_order_items','warehouse: base table denied entirely');
select throws_ok('select factory_price_cny from v_warehouse_sub_order_items','42703',null,'warehouse view cannot expose a cost column');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000004',true);
select is_empty('select * from v_warehouse_sub_order_items','finance: uses base table not warehouse view');
select results_eq($$select factory_price_cny from sub_order_items where sub_order_id='30000000-0000-4000-8000-000000000010'$$,$$values (35.5::numeric)$$,'finance retains snapshot visibility');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000005',true);
select is_empty('select * from v_warehouse_sub_order_items','cs: warehouse view denied');
select is_empty('select * from sub_order_items','cs: cost base table denied');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000006',true);
select is_empty('select * from v_warehouse_sub_order_items','cs_lead: warehouse view denied');
select is_empty('select * from sub_order_items','cs_lead: cost base table denied');
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000007',true);
select results_eq($$select qty from v_warehouse_sub_order_items where sub_order_id='30000000-0000-4000-8000-000000000010'$$,$$values (50::numeric)$$,'admin: safe view readable');
select results_eq($$select factory_price_cny from sub_order_items where sub_order_id='30000000-0000-4000-8000-000000000010'$$,$$values (35.5::numeric)$$,'admin retains base snapshot');
reset role;
update profiles set is_active=false where id='30000000-0000-4000-8000-000000000003';
select set_config('request.jwt.claim.sub','30000000-0000-4000-8000-000000000003',true);
set local role authenticated;
select is_empty('select * from v_warehouse_sub_order_items','disabled warehouse cannot read safe view');
reset role;
select set_config('request.jwt.claim.sub','',true);
set local role anon;
select throws_ok('select * from v_warehouse_sub_order_items','42501',null,'anonymous view access denied');
reset role;
select * from finish();
rollback;
