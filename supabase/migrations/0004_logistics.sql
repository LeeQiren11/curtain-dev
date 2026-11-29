-- =====================================================================
-- 0004_logistics.sql  仓库、批次、包裹、GPS、单证、报关节点（手册 6.3、13）
-- 回退说明：drop 本文件创建的视图、表（逆序）。
-- =====================================================================

create table warehouse_receipts (
  id uuid primary key default gen_random_uuid(),
  sub_order_id uuid not null references sub_orders(id),
  received_by uuid not null references profiles(id),
  received_at timestamptz not null default now(),
  cartons int, weight_kg numeric(10,2), volume_cbm numeric(10,3),
  photos text[] not null default '{}',
  qc_result text not null check (qc_result in ('pass','fail')),
  note text
);

create table shipment_batches (
  id uuid primary key default gen_random_uuid(),
  batch_no text unique not null,
  mode text not null check (mode in ('sea_lcl','sea_fcl','air','road')),
  container_no text, bl_no text,
  dest_country text not null references countries(code),
  status text not null default 'packing'
    check (status in ('packing','gps_attached','export_customs','in_transit',
                      'dest_customs','delivered')),
  etd date, eta date,
  created_at timestamptz not null default now()
);

-- 包裹：一个客户订单在某批次里的一组货，GPS 绑定到包裹，不绑定到单个商品
create table parcels (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references shipment_batches(id),
  order_id uuid not null references orders(id),
  label_no text unique not null,
  cartons int, weight_kg numeric(10,2), volume_cbm numeric(10,3),
  status text not null default 'packing'
    check (status in ('packing','gps_attached','delivered')),
  gps_tag_id uuid
);
create index parcels_order_idx on parcels (order_id);
create index parcels_batch_idx on parcels (batch_id);

create table gps_tags (
  id uuid primary key default gen_random_uuid(),
  tag_code text unique not null,       -- 贴片编号，仓库录入或扫码
  provider text not null,              -- tive, local_a, mock
  status text not null default 'in_stock'
    check (status in ('in_stock','bound','active','signal_abnormal','finished','lost')),
                                       -- signal_abnormal：电量低或长时间无上报，见 13.3
  bound_parcel_id uuid references parcels(id),
  activated_at timestamptz,
  last_seen_at timestamptz
);
alter table parcels add constraint parcels_gps_fk
  foreign key (gps_tag_id) references gps_tags(id);

create table tracking_points (
  id bigserial primary key,
  tag_id uuid not null references gps_tags(id),
  lat double precision not null,
  lng double precision not null,
  accuracy_m int,
  battery_pct int,
  source text not null check (source in ('gps','lbs','wifi','carrier','manual','unknown')),
  recorded_at timestamptz not null,
  raw jsonb,
  unique (tag_id, recorded_at)          -- 去重，重复拉取不会产生重复点
);

create table customs_docs (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid references shipment_batches(id),
  order_id uuid references orders(id),
  doc_type text not null,              -- invoice, packing_list, bl, export_decl, coo
  doc_no text, file_url text,
  uploaded_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

-- 报关与清关节点：每个批次每个节点一条，客户端据此显示时间轴（见 13.6）
create table customs_events (
  id bigserial primary key,
  batch_id uuid not null references shipment_batches(id),
  node text not null check (node in
    ('pending_export','exported','released','dest_clearing','cleared')),
  occurred_at timestamptz not null,
  note text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (batch_id, node)
);

-- ---------------------------------------------------------------------
-- 仓库拼货视图（6.3、E28）：备货单号、SKU、数量、平台订单号、收货标签、目的国。
-- 不含价格和付款信息；“可放行”标记 release_ready 只是一个布尔值（8.1、9.4）。
-- 以视图所有者身份执行，因此在视图内部限定调用者角色，其他角色查询结果为空。
-- 收货标签只输出装箱所需字段，不输出税号。
-- ---------------------------------------------------------------------
create view v_warehouse_pick as
  select so.id            as sub_order_id,
         so.ref_no,
         so.status        as sub_order_status,
         so.warehouse_id,
         s.sku_code,
         soi.qty,
         o.order_no,
         o.consignee->>'name'        as consignee_name,
         o.consignee->>'phone'       as consignee_phone,
         o.consignee->>'address'     as consignee_address,
         o.consignee->>'city'        as consignee_city,
         o.consignee->>'postal_code' as consignee_postal_code,
         o.country_code  as dest_country,
         (o.payment_state = 'fully_paid') as release_ready
  from sub_orders so
  join sub_order_items soi on soi.sub_order_id = so.id
  join skus s              on s.id = soi.sku_id
  join sub_order_links l   on l.sub_order_id = so.id
  join orders o            on o.id = l.order_id
  where auth_role() in ('warehouse','admin');

revoke all on v_warehouse_pick from public, anon;
grant select on v_warehouse_pick to authenticated;

-- 审计挂载
create trigger audit_parcels after insert or update or delete on parcels
  for each row execute function fn_audit();
create trigger audit_gps_tags after insert or update or delete on gps_tags
  for each row execute function fn_audit();
create trigger audit_customs_events after insert or update or delete on customs_events
  for each row execute function fn_audit();

alter table warehouse_receipts enable row level security;
alter table shipment_batches enable row level security;
alter table parcels enable row level security;
alter table gps_tags enable row level security;
alter table tracking_points enable row level security;
alter table customs_docs enable row level security;
alter table customs_events enable row level security;
