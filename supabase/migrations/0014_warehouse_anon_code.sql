-- =====================================================================
-- 0014_warehouse_anon_code.sql  仓库匿名代号（手册 21.3）
--
-- 背景：手册 21.3 规定仓库只能看到匿名代号，看不到收件人姓名、电话、地址。
-- 现状：视图 v_warehouse_pick（0004_logistics.sql）把 orders.consignee 里的
--       name / phone / address / city / postal_code 五个字段直接输出给了
--       warehouse 与 admin 角色。
--
-- 本迁移：
--   1. 新建序列 recipient_code_seq，orders 新增列 recipient_code text not null，
--      默认值 'R' + 6 位补零数字（由序列生成），加唯一约束；已有订单行由默认值
--      表达式自动回填，各行得到不同代号。
--   2. drop 并重建 v_warehouse_pick：保留原有全部非客户资料字段，新增
--      recipient_code，去掉 consignee_name / consignee_phone / consignee_address /
--      consignee_city / consignee_postal_code 五列。视图仍以所有者身份执行，
--      内部 auth_role() in ('warehouse','admin') 过滤、revoke/grant 与原版一致。
--
-- 回退：drop view v_warehouse_pick 后按 0004 原定义重建；
--   alter table orders drop constraint orders_recipient_code_uk,
--                     drop column recipient_code;
--   drop sequence recipient_code_seq;
-- =====================================================================

-- 1) 匿名代号序列
create sequence if not exists recipient_code_seq;

-- 2) orders.recipient_code：靠"列默认值 + 序列"生成，不触碰 fn_create_order
alter table orders
  add column recipient_code text not null
  default ('R' || lpad(nextval('recipient_code_seq')::text, 6, '0'));

alter table orders
  add constraint orders_recipient_code_uk unique (recipient_code);

-- 3) 重建仓库拼货视图：去客户资料，加匿名代号
drop view v_warehouse_pick;

create view v_warehouse_pick as
  select so.id          as sub_order_id,
         so.ref_no,
         so.status      as sub_order_status,
         so.warehouse_id,
         s.sku_code,
         soi.qty,
         o.order_no,
         o.recipient_code,
         o.country_code as dest_country,
         (o.payment_state = 'fully_paid') as release_ready
  from sub_orders so
  join sub_order_items soi on soi.sub_order_id = so.id
  join skus s              on s.id = soi.sku_id
  join sub_order_links l   on l.sub_order_id = so.id
  join orders o            on o.id = l.order_id
  where auth_role() in ('warehouse','admin');

revoke all on v_warehouse_pick from public, anon;
grant select on v_warehouse_pick to authenticated;
