-- Task 1 / handbook 5, 6, 16.1, 20: fail-closed roles and warehouse cost isolation.
-- Approved by project owner: 0011_permission_hardening.sql and
-- v_warehouse_sub_order_items. No new tables, columns, enums, roles or functions.
-- Each existing function is recreated from its installed definition, preserving
-- its signature, security mode, search_path, grants and all business logic.
-- Precondition: migrations 0001-0010 applied in order.
-- Rollback: do NOT restore NULL-unsafe guards or the leaking policy in service.
-- For a disposable rollback exercise only, restore the affected function/policy
-- definitions from 0006/0008/0009/0010 and drop this view. Never edit old files.

-- Explicit, finite replacements: no new business RPC or broad grant changes.
do $migration$
declare
  target regprocedure;
  definition text;
  hardened text;
  replacements integer := 0;
begin
  for target in
    select p.oid::regprocedure
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef
      and p.proname in (
        'fn_submit_payment','fn_review_payment','fn_factory_transition',
        'fn_factory_ship','fn_wh_receive','fn_wh_release','fn_wh_create_batch',
        'fn_wh_add_to_batch','fn_wh_bind_gps','fn_wh_customs_event',
        'fn_wh_advance_batch','fn_factory_submit_product',
        'fn_factory_submit_profile','fn_admin_publish_product','fn_admin_review_profile'
      )
    order by p.proname
  loop
    definition := pg_get_functiondef(target);
    hardened := replace(definition,
      'if v_role not in (', 'if v_role is null or v_role not in (');
    hardened := replace(hardened,
      'if auth_role() not in (', 'if auth_role() is null or auth_role() not in (');
    hardened := replace(hardened,
      'if auth_role() <> ', 'if auth_role() is null or auth_role() <> ');
    if hardened = definition then
      raise exception 'permission_migration_unexpected_function_definition: %', target;
    end if;
    execute hardened; -- pg_get_functiondef emits CREATE OR REPLACE FUNCTION.
    replacements := replacements + 1;
  end loop;
  if replacements <> 15 then
    raise exception 'permission_migration_function_count_invalid: %', replacements;
  end if;
end
$migration$;

-- RLS remains enabled. Narrowing the old permissive policy removes warehouse
-- access to ALL base-table columns; own-factory scope is still enforced.
drop policy sub_order_items_select on public.sub_order_items;
create policy sub_order_items_select on public.sub_order_items
for select to authenticated using (
  auth_role() in ('admin','finance')
  or (auth_role()='factory' and exists (
    select 1 from public.sub_orders so
    where so.id=sub_order_items.sub_order_id
      and so.factory_id=auth_factory_id()
  ))
);

-- Owner-executed, security-barrier projection, analogous to v_warehouse_pick.
-- Row authorization MUST be explicit because owner execution bypasses base RLS.
-- Only logistical item identity/quantity; no prices, order/customer link or PII.
create view public.v_warehouse_sub_order_items with (security_barrier=true) as
select i.id, i.sub_order_id, i.sku_id, i.qty
from public.sub_order_items i
join public.sub_orders so on so.id=i.sub_order_id
where auth_role() in ('warehouse','admin');
revoke all on public.v_warehouse_sub_order_items from public, anon;
grant select on public.v_warehouse_sub_order_items to authenticated;
