-- =====================================================================
-- 本地模拟 Supabase 的最小环境，仅用于 verify-local.sh。
-- 不用于 dev/staging/prod：那些环境由 Supabase 托管，已自带这些对象。
-- 与托管环境的差异：
--   * auth.uid() 读取 request.jwt.claim.sub（托管环境读取 request.jwt.claims）；
--   * anon、authenticated 默认对 public 拥有全部表权限（托管环境的默认值），由 RLS 与 revoke 限制；
--   * extensions 模式对三个角色开放 USAGE，与托管环境一致。
-- =====================================================================
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pgtap with schema extensions;

create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb default '{}'::jsonb
);
create or replace function auth.uid() returns uuid
language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
$$;

create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text, public boolean,
  file_size_limit bigint, allowed_mime_types text[]
);

grant usage on schema public, auth, storage, extensions to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant execute on all functions in schema extensions to anon, authenticated, service_role;
-- Supabase 默认对 public 表授予 anon、authenticated 全部权限，安全完全依赖 RLS 与 revoke
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

-- Supabase 的数据库默认 search_path 包含 extensions（pgcrypto 的 gen_random_bytes 依赖它）
do $$ begin
  execute format('alter database %I set search_path to public, extensions', current_database());
end $$;

-- storage.objects：托管环境由 Storage 服务维护；本地仅保留 fn_submit_payment 校验所需的列
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  created_at timestamptz not null default now(),
  unique (bucket_id, name)
);
