-- =====================================================================
-- 090_chat_bot.test.sql  聊天机器人（0018）
-- 覆盖：知识库初始内容公开可读；机器人消息可写入；客服回复后机器人停止；访客与客户不能改知识库。
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(6);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000090-0000-0000-0000-000000000001', 'csvn90@t', '{}'),
  ('00000090-0000-0000-0000-000000000002', 'cust90@t', '{}');
update profiles set role = 'cs', agent_countries = '{VN}' where id = '00000090-0000-0000-0000-000000000001';

create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

select ok((select count(*) from cms_items where kind = 'faq') >= 20, '知识库初始内容已写入');

set local role anon;
select ok((select count(*) from cms_items where kind = 'faq') >= 20, '匿名访客可读取知识库');
reset role;

insert into chat_conversations (id, visitor_token_hash, country_code) values
  ('00000090-0000-0000-0000-0000000000c1', 'h90', 'VN');
select lives_ok($$insert into chat_messages (conversation_id, sender, body) values ('00000090-0000-0000-0000-0000000000c1', 'bot', '您好')$$,
  '可以写入机器人消息');
select is((select bot_active from chat_conversations where id = '00000090-0000-0000-0000-0000000000c1'), true, '新会话默认由机器人接待');

select pg_temp.as_user('00000090-0000-0000-0000-000000000001');
select fn_chat_agent_send('00000090-0000-0000-0000-0000000000c1', 'Chào bạn');
reset role;
select is((select bot_active from chat_conversations where id = '00000090-0000-0000-0000-0000000000c1'), false, '客服回复后机器人停止');

select pg_temp.as_user('00000090-0000-0000-0000-000000000002');
select throws_ok($$insert into cms_items (kind, title) values ('faq', '{"en":"x"}')$$, '42501', null, '客户不能改知识库');
reset role;

select * from finish();
rollback;
