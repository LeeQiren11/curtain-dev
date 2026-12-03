-- =====================================================================
-- 080_live_chat.test.sql  网页实时对话（0017）
-- 覆盖：分配本国客服；客服按国家/分配可见；客服主管、管理员看全部；其他角色与匿名不可见；
--       回复只能经 fn_chat_agent_send，未分配会话由回复人接手；图片路径必须属于该会话；
--       不能直接 insert；联系渠道新增取值。
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(16);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000080-0000-0000-0000-000000000001', 'csvn80@t', '{}'),
  ('00000080-0000-0000-0000-000000000002', 'csid80@t', '{}'),
  ('00000080-0000-0000-0000-000000000003', 'lead80@t', '{}'),
  ('00000080-0000-0000-0000-000000000004', 'fin80@t',  '{}'),
  ('00000080-0000-0000-0000-000000000005', 'cust80@t', '{}');
update profiles set role = 'cs', agent_countries = '{VN}' where id = '00000080-0000-0000-0000-000000000001';
update profiles set role = 'cs', agent_countries = '{ID}' where id = '00000080-0000-0000-0000-000000000002';
update profiles set role = 'cs_lead' where id = '00000080-0000-0000-0000-000000000003';
update profiles set role = 'finance' where id = '00000080-0000-0000-0000-000000000004';

create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

select is(fn_chat_pick_agent('VN'), '00000080-0000-0000-0000-000000000001'::uuid, '越南访客分配给越南客服');
select is(fn_chat_pick_agent('ID'), '00000080-0000-0000-0000-000000000002'::uuid, '印尼访客分配给印尼客服');
select is(fn_chat_pick_agent('TH'), null::uuid, '没有该国客服时不分配');

insert into chat_conversations (id, visitor_token_hash, country_code, assigned_to) values
  ('00000080-0000-0000-0000-0000000000c1', 'h1', 'VN', '00000080-0000-0000-0000-000000000001'),
  ('00000080-0000-0000-0000-0000000000c2', 'h2', 'TH', null);
insert into chat_messages (conversation_id, sender, body) values
  ('00000080-0000-0000-0000-0000000000c1', 'visitor', 'xin chào'),
  ('00000080-0000-0000-0000-0000000000c2', 'visitor', 'สวัสดี');

select pg_temp.as_user('00000080-0000-0000-0000-000000000001');
select is((select count(*)::int from chat_conversations), 1, '越南客服只看到本国会话');
select is((select count(*)::int from chat_messages), 1, '越南客服只看到本国消息');
select lives_ok($$select fn_chat_agent_send('00000080-0000-0000-0000-0000000000c1', 'Chào bạn')$$, '客服回复本国会话');
select throws_ok($$select fn_chat_agent_send('00000080-0000-0000-0000-0000000000c2', 'hi')$$,
  'P0001', 'conversation_not_found', '客服不能回复别国会话');
select throws_ok($$select fn_chat_agent_send('00000080-0000-0000-0000-0000000000c1', null, 'other/x.png')$$,
  'P0001', 'image_invalid', '图片路径必须属于该会话');
select throws_ok($$insert into chat_messages (conversation_id, sender, body) values ('00000080-0000-0000-0000-0000000000c1', 'agent', 'x')$$,
  '42501', null, '不能直接插入消息');
reset role;

select pg_temp.as_user('00000080-0000-0000-0000-000000000003');
select is((select count(*)::int from chat_conversations), 2, '客服主管看到全部会话');
select lives_ok($$select fn_chat_agent_send('00000080-0000-0000-0000-0000000000c2', 'hello')$$, '客服主管回复未分配会话');
reset role;
select is((select assigned_to from chat_conversations where id = '00000080-0000-0000-0000-0000000000c2'),
  '00000080-0000-0000-0000-000000000003'::uuid, '未分配会话由第一个回复的人接手');

select pg_temp.as_user('00000080-0000-0000-0000-000000000004');
select is((select count(*)::int from chat_conversations), 0, '财务看不到对话');
reset role;

select pg_temp.as_user('00000080-0000-0000-0000-000000000005');
select is((select count(*)::int from chat_messages), 0, '客户账号看不到对话表');
reset role;

set local role anon;
select throws_ok($$select count(*) from chat_messages$$, '42501', null, '匿名无权读取对话');
reset role;

select lives_ok($$insert into contact_channels (country_code, channel, value) values ('VN', 'instagram', 'https://instagram.com/veluno')$$,
  '联系渠道支持 Instagram');

select * from finish();
rollback;
