-- =====================================================================
-- 0001_base.sql  基础：国家、语言、用户资料、厂家、加价规则、系统配置、审计（手册 6、6.4、6.6）
-- 约定：所有表开启 RLS；本迁移只建结构，不写访问策略 → 默认全部拒绝。
--       访问策略统一在 T03 的 0006_rls_policies.sql 中编写并配套测试。
-- 回退说明：本迁移为初始结构，回退即删库重建（仅限 dev/staging）。
-- =====================================================================

create extension if not exists pgcrypto;

create type user_role as enum
  ('customer','factory','warehouse','finance','cs','cs_lead','admin');

create table countries (
  code text primary key,               -- VN, ID, TH, MY
  name jsonb not null,                 -- {en, zh, vi, id}
  enabled boolean not null default false,
  default_locale text not null,
  locales_allowed text[] not null,
  currency text not null,              -- VND, IDR
  tax_label text,                      -- 待会计确认（Q1）
  tax_rate numeric(5,4),
  timezone text not null,
  sort int not null default 0
);

create table locales (
  code text primary key,               -- en, zh, vi, id
  name text not null,
  enabled boolean not null default false,
  fallback text default 'en'
);

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role user_role not null default 'customer',
  full_name text,
  company text,
  phone text,
  country_code text references countries(code),
  locale text references locales(code) default 'en',
  factory_id uuid,                     -- role=factory 时必填
  agent_languages text[] default '{}', -- 客服可服务的语言
  agent_countries text[] default '{}', -- 客服负责的国家
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create function public.auth_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and is_active
$$;

create function public.auth_factory_id() returns uuid
language sql stable security definer set search_path = public as $$
  select factory_id from profiles where id = auth.uid() and is_active
$$;

-- 厂家公开信息（不含成本、加价、联系方式）
create table factories (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,           -- 对外编号，如 F-0001
  name jsonb not null,                 -- 多语言
  intro jsonb,
  capacity jsonb,
  certifications jsonb,
  cover_url text,
  is_public boolean not null default false,
  profile_draft jsonb,                 -- 工厂提交、待审核的资料草稿（见 7.4）
  profile_status text not null default 'approved'
    check (profile_status in ('approved','pending_review')),
  created_at timestamptz not null default now()
);

-- 厂家私密信息：仅 admin、finance 可读
create table factory_private (
  factory_id uuid primary key references factories(id),
  contact_name text, phone text, wechat text, address text,
  bank_info text,
  annual_fee numeric(12,2),
  annual_fee_expires_on date
);

-- 加价规则：仅 admin 可读写。优先级：品类+工厂 > 工厂 > 品类 > 全局
create table pricing_rules (
  id uuid primary key default gen_random_uuid(),
  factory_id uuid references factories(id),
  category text,
  markup_rate numeric(5,4) not null default 0.12,
  created_at timestamptz not null default now()
);

-- 系统配置：所有“可配置”的数值和开关集中在此，仅 admin 可读写（见 6.6）
create table app_settings (
  key text primary key,
  value jsonb not null,
  description text,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 审计日志（6.4）：只允许追加，任何角色都不能改或删
-- ---------------------------------------------------------------------
create table audit_logs (
  id bigserial primary key,
  at timestamptz not null default now(),
  actor uuid, actor_role user_role,
  action text not null,
  table_name text not null, record_id text,
  before jsonb, after jsonb, ip inet
);
revoke update, delete, truncate on audit_logs from public, anon, authenticated;

-- 取请求来源 IP（Cloudflare 头优先）；解析失败返回 null，绝不因此中断业务事务
create function public.fn_request_ip() returns inet
language plpgsql stable as $$
declare v_headers jsonb; v_ip text;
begin
  v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  v_ip := trim(split_part(coalesce(v_headers->>'cf-connecting-ip', v_headers->>'x-forwarded-for', ''), ',', 1));
  return nullif(v_ip, '')::inet;
exception when others then
  return null;
end $$;

-- 通用审计触发器。record_id 依次取 id / sku_id / sub_order_id / factory_id / key
create function public.fn_audit() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_before jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_after  jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_row    jsonb := coalesce(v_after, v_before);
begin
  insert into audit_logs (actor, actor_role, action, table_name, record_id, before, after, ip)
  values (
    auth.uid(),
    auth_role(),
    lower(tg_op),
    tg_table_name,
    coalesce(v_row->>'id', v_row->>'sku_id', v_row->>'sub_order_id', v_row->>'factory_id', v_row->>'key'),
    v_before,
    v_after,
    fn_request_ip()
  );
  return coalesce(new, old);
end $$;

-- 审计日志本身禁止 update/delete（双保险：即使有人误授权限也会被触发器拦截）
create function public.fn_audit_logs_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs_append_only';
end $$;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function fn_audit_logs_immutable();

-- ---------------------------------------------------------------------
-- 用户不能自行修改自己的 role、factory_id、is_active（第 5 章）
-- 管理员（auth_role()='admin'）与服务端（无登录身份，如种子脚本）可以修改
-- ---------------------------------------------------------------------
create function public.fn_protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth_role() is distinct from 'admin'::user_role then
    if new.role is distinct from old.role
       or new.factory_id is distinct from old.factory_id
       or new.is_active is distinct from old.is_active then
      raise exception 'forbidden_profile_field';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_protect_fields before update on profiles
  for each row execute function fn_protect_profile_fields();

-- 注册时自动建资料行，角色一律 customer（内部账号由 admin 在后台改角色）
create function public.fn_handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_locale text := new.raw_user_meta_data->>'locale';
begin
  insert into profiles (id, full_name, locale)
  values (
    new.id,
    new.raw_user_meta_data->>'full_name',
    case when v_locale in (select code from locales where enabled) then v_locale else 'en' end
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function fn_handle_new_user();

-- 审计挂载（本迁移内的表）
create trigger audit_profiles after insert or update or delete on profiles
  for each row execute function fn_audit();
create trigger audit_pricing_rules after insert or update or delete on pricing_rules
  for each row execute function fn_audit();
create trigger audit_app_settings after insert or update or delete on app_settings
  for each row execute function fn_audit();

-- RLS：全部开启，策略见 0006（T03）
alter table countries enable row level security;
alter table locales enable row level security;
alter table profiles enable row level security;
alter table factories enable row level security;
alter table factory_private enable row level security;
alter table pricing_rules enable row level security;
alter table app_settings enable row level security;
alter table audit_logs enable row level security;

-- 工具函数不对匿名开放
revoke execute on function fn_audit(), fn_request_ip(), fn_protect_profile_fields(), fn_handle_new_user() from public, anon, authenticated;
revoke execute on function auth_role(), auth_factory_id() from public, anon;
grant execute on function auth_role(), auth_factory_id() to authenticated;

-- ---------------------------------------------------------------------
-- 存储桶（14.4）：公开桶放产品图、厂家图；其余为私有桶，只通过签名链接访问
-- 上传统一走 /api/upload（服务端校验类型、大小并计算哈希）
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('product-images',  'product-images',  true,  10485760, array['image/jpeg','image/png','image/webp']),
  ('factory-images',  'factory-images',  true,  10485760, array['image/jpeg','image/png','image/webp']),
  ('payment-proofs',  'payment-proofs',  false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf']),
  ('receipt-photos',  'receipt-photos',  false, 10485760, array['image/jpeg','image/png','image/webp']),
  ('shipping-photos', 'shipping-photos', false, 10485760, array['image/jpeg','image/png','image/webp']),
  ('customs-docs',    'customs-docs',    false, 10485760, array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do nothing;
