-- =====================================================================
-- 120_local_currency_fx.test.sql  0023：每日汇率写入、报价单锁定汇率、按报价下单沿用报价汇率
-- =====================================================================
begin;
set local search_path to extensions, public;
select plan(20);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000120-0000-0000-0000-000000000001', 'cs120@t', '{}'),
  ('00000120-0000-0000-0000-000000000002', 'cust120@t', '{}');
update profiles set role = 'cs', agent_countries = '{VN,TH}' where id = '00000120-0000-0000-0000-000000000001';
update profiles set role = 'customer', country_code = 'VN' where id = '00000120-0000-0000-0000-000000000002';
update products set status = 'published' where id = '00000000-0000-0000-0000-0000000b0001';
update countries set enabled = true where code = 'TH';
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('VN', 'bank', '{"en":"XTransfer VN"}', 'Veluno Collection', '8801234567', 'USD', '{"provider":"xtransfer"}', true);

create temp table t_ids (k text primary key, v text);
grant all on t_ids to authenticated, anon;
create or replace function pg_temp.as_user(p_uid uuid) returns void language plpgsql as $$
begin perform set_config('request.jwt.claim.sub', p_uid::text, true); execute 'set local role authenticated'; end $$;

-- ---------- 每日汇率写入 ----------
select pg_temp.as_user('00000120-0000-0000-0000-000000000002');
select throws_ok($$select fn_fx_record_rates('{"VND":26000}', 'x')$$, '42501', null, '客户端不能直接写汇率');
reset role;
set local role anon;
select is((select count(*)::int from fn_public_fx_rates() where country_code = 'VN' and rate = 25000), 1, '访客可读已开放国家的最新汇率');
select is((select count(*)::int from fn_public_fx_rates() where currency = 'CNY'), 0, '公开汇率不含 CNY');
reset role;

-- 种子数据的 VND 汇率是刚写入的：20 小时内跳过
select ok(fn_fx_record_rates('{"VND":26000,"THB":32.5,"CNY":7.3}', 'test')->'skipped' ? 'VND', '近期已有汇率的币种跳过');
select is((select rate from fx_rates where quote = 'THB' order by effective_at desc limit 1), 32.5::numeric, '没有汇率的新币种直接写入');
select is((select source from fx_rates where quote = 'THB' order by effective_at desc limit 1), 'test', '记录汇率来源');
select is((select count(*)::int from fx_rates where quote = 'CNY' and rate = 7.3), 0, 'CNY 不自动更新');

update fx_rates set effective_at = now() - interval '2 days' where quote in ('VND', 'THB', 'IDR');
insert into t_ids select 'r1', fn_fx_record_rates('{"VND":26000,"THB":40,"IDR":18429}', 'test')::text;
select is((select v from t_ids where k = 'r1')::jsonb->'rejected', '["THB"]'::jsonb, '72 小时内的自动汇率相差超过 15% 拒收');
select is((select count(*)::int from audit_logs where action = 'fx_rate_rejected' and record_id = 'THB'), 1, '拒收记审计日志');
select ok((select v from t_ids where k = 'r1')::jsonb->'inserted' ?& array['VND', 'IDR'], '上一条是手动/种子值时直接采用数据源汇率（0024）');
select is((select rate from fx_rates where quote = 'IDR' order by effective_at desc limit 1), 18429::numeric, '旧测试值 16000 被真实汇率替换，不需要手动录入');
update fx_rates set effective_at = now() - interval '4 days' where quote = 'THB';
select is(fn_fx_record_rates('{"THB":40}', 'test')->'inserted', '["THB"]'::jsonb, '自动汇率超过 72 小时后大幅变动也会采用');

-- ---------- 报价单锁定汇率 ----------
select pg_temp.as_user('00000120-0000-0000-0000-000000000001');
insert into t_ids select 'q', fn_cs_create_quote(null, 'VN', '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":60}]', 7)->>'share_token';
reset role;
select is((select fx_usd_to_local from quotes where share_token = (select v from t_ids where k = 'q')), 26000::numeric, '报价生成时锁定当时汇率');
select is((select currency from quotes where share_token = (select v from t_ids where k = 'q')), 'VND', '报价记录本币币种');

-- 之后汇率变化，报价不变（同一事务内 now() 相同，显式错开时间）
insert into fx_rates (quote, rate, effective_at) values ('VND', 27000, now() + interval '1 second');
set local role anon;
select is((fn_quote_by_token((select v from t_ids where k = 'q'))->>'fx_usd_to_local')::numeric, 26000::numeric, '客户查看报价按锁定汇率');
reset role;

-- ---------- 按报价下单沿用报价汇率 ----------
select pg_temp.as_user('00000120-0000-0000-0000-000000000002');
insert into t_ids select 'o', fn_create_order('[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":60}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)::text;
reset role;
select is((select fx_usd_to_local from orders where id = (select v from t_ids where k = 'o')::uuid), 27000::numeric, '普通下单锁定当天汇率');
select pg_temp.as_user('00000120-0000-0000-0000-000000000002');
select lives_ok($$select fn_quote_accept((select v from t_ids where k = 'q'), (select v from t_ids where k = 'o')::uuid)$$, '客户按报价下单');
reset role;
select is((select fx_usd_to_local from orders where id = (select v from t_ids where k = 'o')::uuid), 26000::numeric, '订单改用报价单锁定的汇率');
select is((select amount_local from payments where order_id = (select v from t_ids where k = 'o')::uuid),
          (select round(amount_usd * 26000, 2) from payments where order_id = (select v from t_ids where k = 'o')::uuid), '付款单本币金额按报价汇率重算');

-- Antom 默认按本币扣款
select is((select charge_currency from payment_gateways where provider = 'antom'), 'local', 'Antom 默认按客户本币扣款');

select * from finish();
rollback;
