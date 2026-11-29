-- =====================================================================
-- 基线测试：迁移 0001–0005 之后、0006 策略之前，匿名与普通登录用户
-- 对所有敏感表读到的都是空（RLS 默认拒绝），公开视图不含成本字段。
-- 运行：supabase test db（需本机 Docker，或在 dev 项目上用 pgTAP）
-- T03 在本目录按角色补齐 16.1 矩阵的正向/反向用例，文件按 010_、020_ … 编号。
-- =====================================================================
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

set local role anon;
select is_empty('select * from sku_costs',       'anon 读不到出厂价');
select is_empty('select * from pricing_rules',   'anon 读不到加价率');
select is_empty('select * from factory_private', 'anon 读不到厂家联系方式');
select is_empty('select * from orders',          'anon 读不到订单');
select is_empty('select * from sub_order_links', 'anon 读不到订单与备货单对应');
select is_empty('select * from app_settings',    'anon 读不到系统配置');
select throws_ok('select * from v_warehouse_pick', '42501', null, 'anon 无权读取仓库拼货视图');
reset role;

select hasnt_column('public', 'v_public_skus', 'factory_id', '公开 SKU 视图不输出内部 factory_id');
select hasnt_column('public', 'v_public_skus', 'factory_price_cny', '公开 SKU 视图不含出厂价');

select * from finish();
rollback;
