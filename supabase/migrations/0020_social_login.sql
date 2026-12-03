-- =====================================================================
-- 0020_social_login.sql  社交账号登录：微信、Zalo、WhatsApp（自建流程）
--
-- 负责人 2026-12-03 需求：注册/登录页可用微信、WhatsApp、Zalo、Facebook 等登录，并自动关联账号。
--   - Facebook / Google / Apple 走 Supabase 自带的第三方登录，身份记在 auth.identities，
--     同一个已验证邮箱由 Supabase 自动关联到同一账号，本迁移不涉及。
--   - 微信、Zalo、WhatsApp 不在 Supabase 自带列表里，由网站服务端完成验证，
--     身份记在 social_identities（一个第三方账号只能对应一个网站账号）。
--   - 已登录用户在“我的账户”里点“关联”，即把该第三方账号挂到当前账号下。
--   - whatsapp_otps：WhatsApp 验证码（只存哈希），发送频率与尝试次数在数据库里原子计数。
--
-- 两张表只允许服务端（service_role）写入；用户只能读自己的关联记录。
--
-- 回退：drop function fn_whatsapp_otp_issue(text, text), fn_whatsapp_otp_check(text, text);
--       drop table whatsapp_otps; drop table social_identities;
-- =====================================================================

create table public.social_identities (
  id uuid primary key default gen_random_uuid(),
  provider text not null check (provider in ('wechat', 'zalo', 'whatsapp')),
  provider_uid text not null check (length(provider_uid) between 1 and 200),
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  unique (provider, provider_uid),
  unique (user_id, provider)
);

comment on table public.social_identities is '微信/Zalo/WhatsApp 登录身份与网站账号的对应关系（0020）';

alter table public.social_identities enable row level security;

create policy social_identities_select_self on public.social_identities
  for select to authenticated using (user_id = auth.uid());

revoke insert, update, delete on public.social_identities from anon, authenticated;
revoke all on public.social_identities from anon;

create trigger audit_social_identities after insert or update or delete on public.social_identities
  for each row execute function fn_audit();

-- WhatsApp 验证码：每个号码一行，只保存哈希
create table public.whatsapp_otps (
  phone text primary key check (phone ~ '^[0-9]{8,15}$'),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts int not null default 0,
  last_sent_at timestamptz not null default now(),
  window_started_at timestamptz not null default now(),
  sends_in_window int not null default 1
);

alter table public.whatsapp_otps enable row level security;
revoke all on public.whatsapp_otps from anon, authenticated;

-- 发码：同一号码 60 秒内只能发 1 次，1 小时内最多 5 次。返回 ok / cooldown / too_many
create function public.fn_whatsapp_otp_issue(p_phone text, p_code_hash text) returns text
language plpgsql security definer set search_path = public as $$
declare r whatsapp_otps;
begin
  select * into r from whatsapp_otps where phone = p_phone for update;
  if not found then
    insert into whatsapp_otps (phone, code_hash, expires_at)
    values (p_phone, p_code_hash, now() + interval '10 minutes');
    return 'ok';
  end if;
  if r.last_sent_at > now() - interval '60 seconds' then
    return 'cooldown';
  end if;
  if r.window_started_at > now() - interval '1 hour' and r.sends_in_window >= 5 then
    return 'too_many';
  end if;
  update whatsapp_otps set
    code_hash = p_code_hash,
    expires_at = now() + interval '10 minutes',
    attempts = 0,
    last_sent_at = now(),
    window_started_at = case when r.window_started_at > now() - interval '1 hour' then r.window_started_at else now() end,
    sends_in_window = case when r.window_started_at > now() - interval '1 hour' then r.sends_in_window + 1 else 1 end
  where phone = p_phone;
  return 'ok';
end $$;

-- 校验：最多试 5 次，成功后作废。返回 ok / wrong / expired / too_many / none
create function public.fn_whatsapp_otp_check(p_phone text, p_code_hash text) returns text
language plpgsql security definer set search_path = public as $$
declare r whatsapp_otps;
begin
  select * into r from whatsapp_otps where phone = p_phone for update;
  if not found then return 'none'; end if;
  if r.expires_at < now() then return 'expired'; end if;
  if r.attempts >= 5 then return 'too_many'; end if;
  if r.code_hash = p_code_hash then
    update whatsapp_otps set expires_at = now() - interval '1 second', attempts = 0 where phone = p_phone;
    return 'ok';
  end if;
  update whatsapp_otps set attempts = attempts + 1 where phone = p_phone;
  return 'wrong';
end $$;

revoke execute on function public.fn_whatsapp_otp_issue(text, text) from public, anon, authenticated;
revoke execute on function public.fn_whatsapp_otp_check(text, text) from public, anon, authenticated;
grant execute on function public.fn_whatsapp_otp_issue(text, text) to service_role;
grant execute on function public.fn_whatsapp_otp_check(text, text) to service_role;
grant select, insert, update, delete on public.social_identities to service_role;
grant select, insert, update, delete on public.whatsapp_otps to service_role;
