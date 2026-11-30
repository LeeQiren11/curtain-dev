#!/usr/bin/env python3
"""Generate independent SQL Editor batches; never connects to any database."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "supabase/tests/052_disabled_rpc_and_warehouse_cost.test.sql"
OUT = ROOT / "supabase/tests/manual-052"


def render():
    source = SOURCE.read_text()
    case_block = source.split("insert into disabled_rpc_cases values\n", 1)[1].split(";\ngrant select", 1)[0]
    cases = re.findall(r"\('([^']+)', \$\$(.*?)\$\$\)", case_block, re.S)
    if len(cases) != 18:
        raise RuntimeError("Expected exactly 18 RPC cases; inspect source before proceeding")
    OUT.mkdir(exist_ok=True)
    preflight = """-- READ ONLY. Confirm the dashboard project is curtain-dev before running.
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
"""
    (OUT / "00_preflight.sql").write_text(preflight)
    setup = source.split("insert into auth.users", 1)[1].split("create temp table disabled_rpc_cases", 1)[0]
    setup = "insert into auth.users" + setup
    guard = """do $guard$
begin
 if exists(select 1 from auth.users where id::text like '52000000-0000-4000-8000-%')
 or exists(select 1 from public.orders where id='52000000-0000-4000-8000-000000000101')
 or exists(select 1 from public.sub_orders where id='52000000-0000-4000-8000-000000000201') then
   raise exception 'STOP: test fixtures already exist; report counts, do not delete or retry';
 end if;
end $guard$;
"""
    header = """-- Run THIS WHOLE FILE in a new query, only in confirmed curtain-dev.
-- This is a test, not a migration. Never run on staging/prod.
-- Never select just the middle statements. On any SQL error STOP and report it.
begin;
set local search_path to pg_temp, extensions, public;
"""
    results = """create temp table batch_results(line text);
grant select,insert on pg_temp.batch_results to authenticated;
"""
    trailer = """reset role;
insert into pg_temp.batch_results select * from finish();
select string_agg(line,E'\\n') as complete_test_output from pg_temp.batch_results;
rollback;
"""
    identities = [("finance", "1"), ("admin", "2"), ("warehouse", "3"),
                  ("factory", "4"), ("missing_profile", "999"), ("empty_uid", None)]
    for number, (label, suffix) in enumerate(identities, 1):
        uid = "" if suffix is None else "52000000-0000-4000-8000-" + suffix.zfill(12)
        sql = header + guard + setup + results + "select plan(19);\n"
        sql += f"select set_config('request.jwt.claim.sub','{uid}',true);\nset local role authenticated;\n"
        sql += "insert into pg_temp.batch_results select is(public.auth_role()::text,null::text,'identity has NULL role');\n"
        # No case table is looked up after switching roles: every statement is literal.
        for name, statement in cases:
            sql += ("insert into pg_temp.batch_results select throws_ok($rpc$" + statement
                    + "$rpc$,'P0001','forbidden_role','" + label + ": " + name + "');\n")
        sql += trailer
        (OUT / f"{number:02d}_{label}.sql").write_text(sql)
    warehouse_setup = source.split("-- 1b:", 1)[1].split("update profiles", 1)[1].split("select set_config", 1)[0]
    sql = header + guard + setup + results + "select plan(2);\n"
    sql += "update profiles" + warehouse_setup
    sql += """-- This INVOKER helper does not elevate privileges. Only SELECT permission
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
""" + trailer
    (OUT / "07_warehouse_cost.sql").write_text(sql)
    print(f"Generated 8 SQL files in {OUT}; database not contacted")


if __name__ == "__main__":
    render()
