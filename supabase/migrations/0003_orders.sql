-- =====================================================================
-- 0003_orders.sql  订单、付款、仓库、备货单、结算（手册 6.2）
-- 铁律：orders、payments、sub_orders 不向任何角色（含 admin）开放直接 update，
--       状态变更只通过 fn_* 函数（第 5 章、E31）。fn_* 函数在后续迁移中实现（见 docs/FRAMEWORK.md §6）。
-- 回退说明：drop 本文件创建的表与类型（逆序）。
-- =====================================================================

create type payment_plan as enum ('full','deposit30','deposit50');
create type order_status as enum
  ('pending_payment','payment_review','confirmed','in_fulfillment',
   'shipped','delivered','completed','cancelled');
create type payment_state as enum
  ('unpaid','first_review','first_confirmed','balance_review','fully_paid');
create type payment_kind as enum ('deposit','balance','full');
-- 付款单状态：pending 待提交凭证；submitted 已提交待财务核实；
--   partial 财务已确认部分款项、待补缴；approved 财务已确认；rejected 已驳回
create type review_status as enum ('pending','submitted','partial','approved','rejected');
create type order_source as enum ('web','cs_assisted','sales_onsite','exhibition');

create table orders (
  id uuid primary key default gen_random_uuid(),
  order_no text unique not null,       -- 如 SO260101-0001
  customer_id uuid not null references profiles(id),
  country_code text not null references countries(code),
  display_currency text not null,
  fx_usd_to_local numeric(18,6) not null,   -- 下单时锁定，之后不变
  total_usd numeric(14,2) not null,
  plan payment_plan not null,
  status order_status not null default 'pending_payment',
  payment_state payment_state not null default 'unpaid',
  source order_source not null default 'web',
  created_by uuid references profiles(id), -- 代客下单时为客服
  quote_id uuid,
  exhibition_id uuid,
  consignee jsonb not null,            -- 收货人、地址、电话、税号（结构见 apps/web/lib/validation/consignee.ts）
  note text,
  cancel_reason text,                  -- customer, admin, payment_timeout
  created_at timestamptz not null default now()
);
create index orders_customer_idx on orders (customer_id, created_at desc);
create index orders_country_state_idx on orders (country_code, payment_state);

create table order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  sku_id uuid not null references skus(id),
  qty numeric(12,2) not null check (qty > 0),
  unit_price_usd numeric(12,4) not null,    -- 下单时快照
  line_total_usd numeric(14,2) not null
);
create index order_items_order_idx on order_items (order_id);

create table payment_accounts (
  id uuid primary key default gen_random_uuid(),
  country_code text not null references countries(code),
  type text not null check (type in ('bank','qr')),
  label jsonb not null,                -- 展示名称，多语言
  account_name text,                   -- 户名
  account_no text,                     -- 银行账号（type = bank）
  qr_image_url text,                   -- VietQR、QRIS 等收款码图片（type = qr）
  currency text not null,              -- VND, IDR, USD
  details jsonb not null default '{}', -- 银行名称、分行、SWIFT 等其他信息
  is_active boolean not null default true
);

-- 付款单：下单时由 fn_create_order 生成（见 9.3），提交凭证只更新这一行
create table payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id),
  kind payment_kind not null,
  amount_usd numeric(14,2) not null,   -- 应付（USD）
  amount_local numeric(18,2) not null, -- 应付（本币，按下单时锁定的汇率）
  currency text not null,
  account_id uuid references payment_accounts(id),
  account_snapshot jsonb,              -- 提交凭证时写入当时的收款账户内容
  reference_code text unique not null, -- 付款备注码，财务对账用
  status review_status not null default 'pending',
  proof_url text,
  proof_hash text,                     -- 凭证文件哈希，防重复使用
  paid_amount numeric(18,2),           -- 客户声明的付款金额（本币）
  paid_at timestamptz,                 -- 客户声明的付款时间
  actual_amount numeric(18,2) not null default 0, -- 财务确认的累计实收（本币）
  fee_amount numeric(18,2),            -- 手续费
  fx_note text,                        -- 手续费、汇差说明
  submitted_by uuid references profiles(id),
  submitted_at timestamptz,
  submit_note text,                    -- 客服代传时必填
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  second_reviewed_by uuid references profiles(id), -- 差额超阈值时的 admin 二次确认人
  reject_reason text,
  bank_txn_ref text,                   -- 银行流水号
  created_at timestamptz not null default now()
);
create index payments_order_idx on payments (order_id);
create index payments_status_idx on payments (status, submitted_at);

-- 同一凭证文件只能用于一张付款单
create unique index payments_proof_hash_uk on payments (proof_hash)
  where proof_hash is not null;

create table warehouses (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  name text not null,
  address text not null,
  contact text
);

-- 备货单：工厂看到的订单。不含 order_id、客户、售价。
create table sub_orders (
  id uuid primary key default gen_random_uuid(),
  ref_no text unique not null,         -- 如 FO260101-0001
  factory_id uuid not null references factories(id),
  warehouse_id uuid not null references warehouses(id),
  status text not null default 'dispatched'
    check (status in ('dispatched','accepted','in_production','shipped_to_warehouse',
                      'received','qc_failed','ready_for_batch','batched','closed')),
  due_date date,                       -- 交期
  expected_arrival_date date,          -- 预计到仓日期，工厂发货时填写
  domestic_carrier text,
  domestic_tracking_no text,
  created_at timestamptz not null default now()
);
create index sub_orders_factory_idx on sub_orders (factory_id, created_at desc);

create table sub_order_items (
  id uuid primary key default gen_random_uuid(),
  sub_order_id uuid not null references sub_orders(id) on delete cascade,
  sku_id uuid not null references skus(id),
  qty numeric(12,2) not null,
  factory_price_cny numeric(12,4) not null  -- 派单时快照
);
create index sub_order_items_sub_idx on sub_order_items (sub_order_id);

-- 备货单与订单的对应关系：仅 admin 可读，工厂永远读不到
create table sub_order_links (
  sub_order_id uuid primary key references sub_orders(id),
  order_id uuid not null references orders(id)
);
create index sub_order_links_order_idx on sub_order_links (order_id);

create table settlements (
  id uuid primary key default gen_random_uuid(),
  factory_id uuid not null references factories(id),
  sub_order_id uuid not null unique references sub_orders(id),
  amount_cny numeric(14,2) not null,
  status text not null default 'payable' check (status in ('payable','paid')),
  paid_at timestamptz
);

-- 审计挂载
create trigger audit_orders after insert or update or delete on orders
  for each row execute function fn_audit();
create trigger audit_payments after insert or update or delete on payments
  for each row execute function fn_audit();
create trigger audit_sub_orders after insert or update or delete on sub_orders
  for each row execute function fn_audit();
create trigger audit_payment_accounts after insert or update or delete on payment_accounts
  for each row execute function fn_audit();
create trigger audit_settlements after insert or update or delete on settlements
  for each row execute function fn_audit();

alter table orders enable row level security;
alter table order_items enable row level security;
alter table payment_accounts enable row level security;
alter table payments enable row level security;
alter table warehouses enable row level security;
alter table sub_orders enable row level security;
alter table sub_order_items enable row level security;
alter table sub_order_links enable row level security;
alter table settlements enable row level security;

-- 三张核心表：显式收回客户端的写权限（双保险，RLS 之外再加一层）
revoke insert, update, delete, truncate on orders, payments, sub_orders from anon, authenticated;
