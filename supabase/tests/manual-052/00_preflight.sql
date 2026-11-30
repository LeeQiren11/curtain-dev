-- READ ONLY. Confirm the dashboard project is curtain-dev before running.
select current_database() as database_name,
 exists(select 1 from pg_extension where extname='pgtap') as has_pgtap,
 to_regclass('public.orders') is not null as has_orders,
 to_regclass('public.v_warehouse_sub_order_items') is not null as has_warehouse_projection;
-- Report only counts of this test's fixtures; never delete residual data.
select 'auth.users' as relation, count(*) as fixture_count from auth.users
 where id::text like '52000000-0000-4000-8000-%'
union all select 'profiles',count(*) from public.profiles
 where id::text like '52000000-0000-4000-8000-%'
union all select 'orders',count(*) from public.orders
 where id in ('52000000-0000-4000-8000-000000000101')
union all select 'sub_orders',count(*) from public.sub_orders
 where id='52000000-0000-4000-8000-000000000201';
