-- =====================================================================
-- 0017_live_chat.sql  网页实时对话 + 更多联系渠道
--
-- 负责人 2026-12-03 新需求：
--   1. 每页“联系客服”：WhatsApp、Zalo、微信、邮箱、Facebook、Instagram，后台可改。
--      contact_channels.channel 增加 email、facebook、instagram、line、telegram。
--   2. 按访客所在国家（Cloudflare IP 国家 / 已选国家）分配该国客服。
--   3. 站内网页对话：访客在网页发起咨询（文字 + 图片），客服在后台实时回复。
--      访客不需要登录：服务端用随机令牌（httpOnly Cookie）识别会话，数据库只存令牌的 sha256。
--      访客侧的读写只经服务端接口（service_role），表上不给 anon 任何权限；
--      客服侧走 RLS：客服看本人负责国家或分配给本人的会话，客服主管与管理员看全部。
--      客服回复只能经 fn_chat_agent_send（security definer），不开放直接 insert。
--   4. 私有存储桶 chat-media 存对话图片，读取一律用服务端生成的签名链接。
--
-- 回退：drop table chat_messages, chat_conversations; drop function fn_chat_*;
--       恢复 contact_channels_channel_check 为 0005 的取值；delete from storage.buckets where id = 'chat-media'（需先清空）。
-- =====================================================================

-- 1) 联系渠道取值
alter table contact_channels drop constraint if exists contact_channels_channel_check;
alter table contact_channels add constraint contact_channels_channel_check
  check (channel in ('webchat', 'whatsapp', 'messenger', 'zalo', 'wechat', 'email', 'facebook', 'instagram', 'line', 'telegram'));

-- 2) 会话与消息
create table if not exists chat_conversations (
  id uuid primary key default gen_random_uuid(),
  visitor_token_hash text not null unique,      -- sha256(访客令牌)，令牌本身只在访客浏览器的 httpOnly Cookie 里
  customer_id uuid references profiles(id),     -- 已登录客户发起时记录
  visitor_name text check (char_length(visitor_name) <= 80),
  visitor_contact text check (char_length(visitor_contact) <= 120),
  country_code text references countries(code),
  locale text,
  page_url text check (char_length(page_url) <= 500),
  assigned_to uuid references profiles(id),
  status text not null default 'open' check (status in ('open', 'closed')),
  last_message_at timestamptz not null default now(),
  last_visitor_message_at timestamptz,
  agent_read_at timestamptz,
  visitor_read_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists chat_conversations_list_idx on chat_conversations (status, last_message_at desc);
create index if not exists chat_conversations_country_idx on chat_conversations (country_code);

create table if not exists chat_messages (
  id bigserial primary key,
  conversation_id uuid not null references chat_conversations(id) on delete cascade,
  sender text not null check (sender in ('visitor', 'agent', 'system')),
  agent_id uuid references profiles(id),
  body text check (char_length(body) <= 4000),
  image_path text check (char_length(image_path) <= 300),
  created_at timestamptz not null default now(),
  check (coalesce(btrim(body), '') <> '' or image_path is not null)
);
create index if not exists chat_messages_conv_idx on chat_messages (conversation_id, id);

alter table chat_conversations enable row level security;
alter table chat_messages enable row level security;

-- 客服是否能看这个会话
create or replace function public.fn_chat_visible(p_conversation_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  r user_role := auth_role();
  uid uuid := auth.uid();
  c record;
begin
  if uid is null or r is null then return false; end if;
  if r in ('admin', 'cs_lead') then return true; end if;
  if r <> 'cs' then return false; end if;
  select assigned_to, country_code into c from chat_conversations where id = p_conversation_id;
  if not found then return false; end if;
  return coalesce(c.assigned_to = uid, false) or coalesce(c.country_code = any (fn_auth_agent_countries()), false);
end $$;
revoke all on function fn_chat_visible(uuid) from public, anon;
grant execute on function fn_chat_visible(uuid) to authenticated;

create policy chat_conversations_staff_read on chat_conversations for select to authenticated
  using (fn_chat_visible(id));
create policy chat_messages_staff_read on chat_messages for select to authenticated
  using (fn_chat_visible(conversation_id));

revoke all on chat_conversations, chat_messages from anon;
revoke insert, update, delete on chat_conversations, chat_messages from authenticated;
grant select on chat_conversations, chat_messages to authenticated;
revoke all on sequence chat_messages_id_seq from anon, authenticated;

-- 3) 分配客服：该国在岗客服中，当前未结束会话最少的一位；没有则返回 null（由客服主管/管理员接待）
create or replace function public.fn_chat_pick_agent(p_country text) returns uuid
language sql stable security definer set search_path = public as $$
  select p.id
  from profiles p
  where p.role = 'cs' and p.is_active and p_country = any (p.agent_countries)
  order by (select count(*) from chat_conversations c where c.assigned_to = p.id and c.status = 'open'), random()
  limit 1
$$;
revoke all on function fn_chat_pick_agent(text) from public, anon, authenticated;

-- 4) 客服回复（文字或图片路径）。未分配的会话由第一个回复的客服接手。
create or replace function public.fn_chat_agent_send(p_conversation_id uuid, p_body text, p_image_path text default null)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v_id bigint;
begin
  if uid is null then raise exception 'unauthenticated'; end if;
  if auth_role() is null or auth_role() not in ('cs', 'cs_lead', 'admin') then raise exception 'forbidden_role'; end if;
  if not fn_chat_visible(p_conversation_id) then raise exception 'conversation_not_found'; end if;
  if coalesce(btrim(p_body), '') = '' and p_image_path is null then raise exception 'message_empty'; end if;
  if p_image_path is not null and p_image_path not like p_conversation_id::text || '/%' then
    raise exception 'image_invalid';
  end if;

  insert into chat_messages (conversation_id, sender, agent_id, body, image_path)
  values (p_conversation_id, 'agent', uid, nullif(btrim(p_body), ''), p_image_path)
  returning id into v_id;

  update chat_conversations
     set last_message_at = now(), agent_read_at = now(), status = 'open',
         assigned_to = coalesce(assigned_to, uid)
   where id = p_conversation_id;
  return v_id;
end $$;
revoke all on function fn_chat_agent_send(uuid, text, text) from public, anon;
grant execute on function fn_chat_agent_send(uuid, text, text) to authenticated;

-- 5) 客服操作：标记已读、结束/重开、转给自己
create or replace function public.fn_chat_agent_update(p_conversation_id uuid, p_action text)
returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'unauthenticated'; end if;
  if auth_role() is null or auth_role() not in ('cs', 'cs_lead', 'admin') then raise exception 'forbidden_role'; end if;
  if not fn_chat_visible(p_conversation_id) then raise exception 'conversation_not_found'; end if;
  case p_action
    when 'read' then update chat_conversations set agent_read_at = now() where id = p_conversation_id;
    when 'close' then update chat_conversations set status = 'closed' where id = p_conversation_id;
    when 'reopen' then update chat_conversations set status = 'open' where id = p_conversation_id;
    when 'claim' then update chat_conversations set assigned_to = uid where id = p_conversation_id;
    else raise exception 'action_invalid';
  end case;
end $$;
revoke all on function fn_chat_agent_update(uuid, text) from public, anon;
grant execute on function fn_chat_agent_update(uuid, text) to authenticated;

-- 6) 实时推送：客服后台订阅新消息（RLS 决定每个客服收到哪些）
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_messages') then
      execute 'alter publication supabase_realtime add table public.chat_messages';
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'chat_conversations') then
      execute 'alter publication supabase_realtime add table public.chat_conversations';
    end if;
  end if;
end $$;

-- 7) 对话图片桶（私有，只经服务端签名链接读取）
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chat-media', 'chat-media', false, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do nothing;
