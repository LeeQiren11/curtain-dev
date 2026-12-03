-- =====================================================================
-- 100_ops_completion.test.sql  0019：电子图册、工厂结算付款登记、报表、贴片入库、报价单
-- =====================================================================
begin;
set local search_path to extensions, public;

select plan(30);

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000100-0000-0000-0000-000000000001', 'fac100@t', '{}'),
  ('00000100-0000-0000-0000-000000000002', 'adm100@t', '{}'),
  ('00000100-0000-0000-0000-000000000003', 'fin100@t', '{}'),
  ('00000100-0000-0000-0000-000000000004', 'wh100@t', '{}'),
  ('00000100-0000-0000-0000-000000000005', 'csvn100@t', '{}'),
  ('00000100-0000-0000-0000-000000000006', 'custvn100@t', '{}'),
  ('00000100-0000-0000-0000-000000000007', 'custid100@t', '{}');
update profiles set role = 'factory', factory_id = '00000000-0000-0000-0000-00000000f001' where id = '00000100-0000-0000-0000-000000000001';
update profiles set role = 'admin' where id = '00000100-0000-0000-0000-000000000002';
update profiles set role = 'finance' where id = '00000100-0000-0000-0000-000000000003';
update profiles set role = 'warehouse' where id = '00000100-0000-0000-0000-000000000004';
update profiles set role = 'cs', agent_countries = '{VN}' where id = '00000100-0000-0000-0000-000000000005';
update profiles set role = 'customer', country_code = 'VN', full_name = 'Nguyen Test' where id = '00000100-0000-0000-0000-000000000006';
update profiles set role = 'customer', country_code = 'ID' where id = '00000100-0000-0000-0000-000000000007';
update products set status = 'published' where id = '00000000-0000-0000-0000-0000000b0001';

create temp table t_ids (k text primary key, v text);
grant all on t_ids to authenticated, anon;
create or replace function pg_temp.as_user(p_uid uuid) returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_uid::text, true);
  execute 'set local role authenticated';
end $$;

-- ---------- 电子图册 ----------
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select throws_ok($$select fn_submit_album(null, 'curtain', '{"zh":"图册"}', 'images', null,
  array['https://x.supabase.co/storage/v1/object/public/catalog-albums/00000100-0000-0000-0000-000000000002/a.jpg'], null)$$,
  'P0001', 'album_file_invalid', '工厂不能引用别人上传的文件');
select throws_ok($$select fn_submit_album(null, 'curtain', '{"en":"x"}', 'images', null,
  array['https://x.supabase.co/storage/v1/object/public/catalog-albums/00000100-0000-0000-0000-000000000001/a.jpg'], null)$$,
  'P0001', 'name_zh_required', '图册必须有中文标题');
insert into t_ids values ('album', fn_submit_album(null, 'curtain', '{"zh":"遮光布图册"}', 'pdf',
  'https://x.supabase.co/storage/v1/object/public/catalog-albums/00000100-0000-0000-0000-000000000001/c.pdf',
  array['https://x.supabase.co/storage/v1/object/public/catalog-albums/00000100-0000-0000-0000-000000000001/p1.jpg',
        'https://x.supabase.co/storage/v1/object/public/catalog-albums/00000100-0000-0000-0000-000000000001/p2.jpg'], null)::text);
select is((select status from catalog_albums where id = (select v::uuid from t_ids where k = 'album')), 'pending_review', '工厂提交后待审核');
select throws_ok($$select fn_admin_review_album((select v::uuid from t_ids where k = 'album'), 'publish')$$,
  'P0001', 'forbidden_role', '工厂不能自行发布图册');
reset role;

set local role anon;
select is((select count(*)::int from v_public_albums), 0, '未发布图册前台看不到');
select throws_ok($$select count(*) from catalog_albums$$, '42501', null, '匿名访客不能直接读图册表');
reset role;

select pg_temp.as_user('00000100-0000-0000-0000-000000000002');
select throws_ok($$select fn_admin_review_album((select v::uuid from t_ids where k = 'album'), 'reject')$$,
  'P0001', 'note_required', '驳回必须填写原因');
select lives_ok($$select fn_admin_review_album((select v::uuid from t_ids where k = 'album'), 'publish')$$, '管理员发布图册');
reset role;

set local role anon;
select is((select factory_code from v_public_albums limit 1), 'F-0001', '发布后前台可见，只显示厂家编号');
select is((select page_count from v_public_albums limit 1), 2, '页数正确');
reset role;

select pg_temp.as_user('00000100-0000-0000-0000-000000000006');
select throws_ok($$select fn_submit_album(null, 'curtain', '{"zh":"x"}', 'images', null, array['a'], null)$$,
  'P0001', 'forbidden_role', '客户不能上传图册');
reset role;

-- ---------- 工厂结算 ----------
insert into sub_orders (id, ref_no, factory_id, warehouse_id, status) values
  ('00000100-0000-0000-0000-0000000000a1', 'FO-T100-1', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'received'),
  ('00000100-0000-0000-0000-0000000000a2', 'FO-T100-2', '00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-00000000a001', 'received');
insert into settlements (id, factory_id, sub_order_id, amount_cny) values
  ('00000100-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000f001', '00000100-0000-0000-0000-0000000000a1', 1775.00),
  ('00000100-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000f001', '00000100-0000-0000-0000-0000000000a2', 300.00);

select pg_temp.as_user('00000100-0000-0000-0000-000000000003');
select is((select count(*)::int from v_fin_settlements where factory_code = 'F-0001'), 2, '财务能看到应付记录');
reset role;
select pg_temp.as_user('00000100-0000-0000-0000-000000000004');
select is((select count(*)::int from v_fin_settlements), 0, '仓库看不到结算视图');
reset role;
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select is((select count(*)::int from v_fin_settlements), 0, '工厂经结算视图读不到数据');
select throws_ok($$select fn_fin_mark_settlements_paid(array['00000100-0000-0000-0000-0000000000b1'::uuid], current_date, 'BANK-1')$$,
  'P0001', 'forbidden_role', '工厂不能登记付款');
reset role;

select pg_temp.as_user('00000100-0000-0000-0000-000000000003');
select throws_ok($$select fn_fin_mark_settlements_paid(array['00000100-0000-0000-0000-0000000000b1'::uuid], current_date, ' ')$$,
  'P0001', 'paid_ref_required', '付款登记必须填付款流水号');
select is(fn_fin_mark_settlements_paid(array['00000100-0000-0000-0000-0000000000b1'::uuid, '00000100-0000-0000-0000-0000000000b2'::uuid],
  current_date, 'BANK-1', '十二月第一批'), 2, '财务批量登记已付');
select is((select paid_amount_cny from settlements where id = '00000100-0000-0000-0000-0000000000b1'), 1775.00::numeric, '实付金额默认等于应付');
select throws_ok($$select fn_fin_mark_settlements_paid(array['00000100-0000-0000-0000-0000000000b1'::uuid], current_date, 'BANK-2')$$,
  'P0001', 'settlement_already_paid', '已付不能重复登记');
select ok((fn_fin_report(current_date - 30, current_date)) ? 'by_factory', '财务可以查看报表');
reset role;

-- 工厂仍可读本厂结算记录（只读）
select pg_temp.as_user('00000100-0000-0000-0000-000000000001');
select is((select count(*)::int from settlements where status = 'paid'), 2, '工厂能看到本厂已付结算');
reset role;

select pg_temp.as_user('00000100-0000-0000-0000-000000000005');
select throws_ok($$select fn_fin_report(current_date - 30, current_date)$$, 'P0001', 'forbidden_role', '客服不能看财务报表');
reset role;

-- ---------- 贴片入库 ----------
select pg_temp.as_user('00000100-0000-0000-0000-000000000004');
select is(fn_wh_register_gps_tags(array['T100-A', 'T100-B', 'T100-A', 'bad code!']), 2, '仓库登记贴片，重复与非法编号忽略');
select is(fn_wh_register_gps_tags(array['T100-A']), 0, '已存在的贴片不重复登记');
reset role;

-- ---------- 报价单 ----------
select pg_temp.as_user('00000100-0000-0000-0000-000000000005');
select is((select count(*)::int from fn_cs_find_customers('custvn100')), 1, '客服能查到本国客户');
select is((select count(*)::int from fn_cs_find_customers('custid100')), 0, '客服查不到其他国家客户');
select throws_ok($$select fn_cs_create_quote(null, 'ID', '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":50}]')$$,
  'P0001', 'country_not_allowed', '客服不能给不负责的国家报价');
select throws_ok($$select fn_cs_create_quote(null, 'VN', '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":5}]')$$,
  'P0001', 'moq_not_met', '报价同样校验起订量');
insert into t_ids values ('quote', fn_cs_create_quote('00000100-0000-0000-0000-000000000006', 'VN',
  '[{"sku_id":"00000000-0000-0000-0000-0000000c0001","qty":60}]', 7, 'test')->>'share_token');
reset role;

set local role anon;
select is((fn_quote_by_token((select v from t_ids where k = 'quote'))->>'status'), 'sent', '客户凭链接可在线查看报价');
select ok(position('factory_price' in fn_quote_by_token((select v from t_ids where k = 'quote'))::text) = 0, '报价链接不含出厂价');
reset role;

select * from finish();
rollback;
