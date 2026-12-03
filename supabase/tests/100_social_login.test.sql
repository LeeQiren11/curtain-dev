-- =====================================================================
-- 100_social_login.test.sql  社交账号登录（0020）
-- 覆盖：用户只能读自己的关联；不能自己写；匿名读不到；验证码函数不对外开放；
--       发码冷却与校验次数限制。
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(10);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000100-0000-0000-0000-000000000001', 'a100@t', '{}'),
  ('00000100-0000-0000-0000-000000000002', 'b100@t', '{}');
insert into social_identities (provider, provider_uid, user_id) values
  ('wechat', 'union-a', '00000100-0000-0000-0000-000000000001'),
  ('zalo',   'zalo-b',  '00000100-0000-0000-0000-000000000002');

create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select is((select count(*)::int from social_identities), 1, '用户只看到自己的关联');
select is((select provider from social_identities), 'wechat', '看到的是自己的微信关联');
select throws_ok($$insert into social_identities (provider, provider_uid, user_id)
  values ('zalo', 'x', '00000100-0000-0000-0000-000000000001')$$, '42501', null, '用户不能自己写关联');
select throws_ok($$select fn_whatsapp_otp_check('84900000000', 'h')$$, '42501', null, '用户不能调用验证码校验');
reset role;

set local role anon;
select throws_ok('select * from social_identities', '42501', null, '匿名读不到关联表');
reset role;

select is(fn_whatsapp_otp_issue('84900000000', 'h1'), 'ok', '首次发码成功');
select is(fn_whatsapp_otp_issue('84900000000', 'h2'), 'cooldown', '60 秒内不能再发');
select is(fn_whatsapp_otp_check('84900000000', 'bad'), 'wrong', '错码返回 wrong');
select is(fn_whatsapp_otp_check('84900000000', 'h1'), 'ok', '正确验证码通过');
select is(fn_whatsapp_otp_check('84900000000', 'h1'), 'expired', '验证码用过即作废');

select * from finish();
rollback;
