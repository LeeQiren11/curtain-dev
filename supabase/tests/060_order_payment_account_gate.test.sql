-- =====================================================================
-- 060_order_payment_account_gate.test.sql  下单收款账户闸门（0013）
-- 覆盖：占位账户拒（客户/客服）、合格账户通过（客户/客服）、qr 空图/占位图拒、纯零账号拒。
-- 运行：supabase test db（或 supabase/scripts/verify-local.sh）
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(7);

-- ---------- 夹具 ----------
insert into auth.users (id, email, raw_user_meta_data) values
  ('0000000e-0000-0000-0000-000000000001', 'cust-vn@t', '{"locale":"vi"}'),
  ('0000000e-0000-0000-0000-000000000002', 'cust-id@t', '{"locale":"id"}'),
  ('0000000e-0000-0000-0000-000000000003', 'cs-vn@t',   '{"locale":"vi"}');

update profiles set role = 'customer', country_code = 'VN' where id = '0000000e-0000-0000-0000-000000000001';
update profiles set role = 'customer', country_code = 'ID' where id = '0000000e-0000-0000-0000-000000000002';
update profiles set role = 'cs', agent_countries = '{VN}', agent_languages = '{vi}' where id = '0000000e-0000-0000-0000-000000000003';

create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

-- =====================================================================
-- 一、种子占位账户 → 客户与客服下单都被拒
-- =====================================================================
select pg_temp.as_user('0000000e-0000-0000-0000-000000000001');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)$$,
  'P0001', 'country_no_payment_account', '种子占位账户：客户下单被拒');

select pg_temp.as_user('0000000e-0000-0000-0000-000000000003');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A2","phone":"0900","address":"HCM 2"}'::jsonb, '0000000e-0000-0000-0000-000000000001')$$,
  'P0001', 'country_no_payment_account', '种子占位账户：客服代客下单被拒');
reset role;

-- =====================================================================
-- 二、插入合格银行账户 → 客户与客服下单都成功
-- =====================================================================
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('VN', 'bank', '{"en":"Test Bank","vi":"Test Bank","zh":"测试银行"}', 'Veluno Test Account', '1900123456789', 'VND', '{"bank":"TestBank"}', true);

select pg_temp.as_user('0000000e-0000-0000-0000-000000000001');
select lives_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A","phone":"0900","address":"HCM 1"}'::jsonb)$$, '合格银行账户：客户下单成功');
reset role;

select pg_temp.as_user('0000000e-0000-0000-0000-000000000003');
select lives_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'VN', 'full',
  '{"name":"A2","phone":"0900","address":"HCM 2"}'::jsonb, '0000000e-0000-0000-0000-000000000001')$$,
  '合格银行账户：客服代客下单成功');
reset role;

-- =====================================================================
-- 三、二维码账户：qr_image_url 为空 → 拒
-- =====================================================================
delete from payment_accounts where country_code = 'ID';
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, qr_image_url, is_active) values
  ('ID', 'qr', '{"en":"Test QR","id":"Test QR","zh":"测试码"}', 'Veluno QR', null, 'IDR', '{}', null, true);

select pg_temp.as_user('0000000e-0000-0000-0000-000000000002');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'ID', 'full',
  '{"name":"B","phone":"0901","address":"JKT 1"}'::jsonb)$$,
  'P0001', 'country_no_payment_account', 'qr 账户 qr_image_url 为空：被拒');
reset role;

-- =====================================================================
-- 四、二维码账户：qr_image_url 为占位 → 拒
-- =====================================================================
update payment_accounts set qr_image_url = 'TODO-qr' where country_code = 'ID';

select pg_temp.as_user('0000000e-0000-0000-0000-000000000002');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'ID', 'full',
  '{"name":"B","phone":"0901","address":"JKT 1"}'::jsonb)$$,
  'P0001', 'country_no_payment_account', 'qr 账户 qr_image_url 为占位：被拒');
reset role;

-- =====================================================================
-- 五、账号为纯零 → 拒
-- =====================================================================
delete from payment_accounts where country_code = 'ID';
insert into payment_accounts (country_code, type, label, account_name, account_no, currency, details, is_active) values
  ('ID', 'bank', '{"en":"Zero Acct","id":"Zero Acct","zh":"纯零账户"}', 'Real Name', '000000000', 'IDR', '{}', true);

select pg_temp.as_user('0000000e-0000-0000-0000-000000000002');
select throws_ok($$select fn_create_order(
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]'::jsonb, 'ID', 'full',
  '{"name":"B","phone":"0901","address":"JKT 1"}'::jsonb)$$,
  'P0001', 'country_no_payment_account', '账号为纯零：被拒');
reset role;

select * from finish();
rollback;
