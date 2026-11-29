-- =====================================================================
-- 0002_catalog.sql  产品与价格（手册 6.1）
-- 关键：成本 sku_costs、售价 sku_prices 与产品基础表分开；
--       工厂读得到自己的 skus，但读不到 sku_prices；客户读不到 sku_costs。
-- 回退说明：drop 本文件创建的视图、函数、表（逆序）。
-- =====================================================================

create table products (
  id uuid primary key default gen_random_uuid(),
  factory_id uuid not null references factories(id),
  category text not null,              -- curtain, sheer, sofa
  name jsonb not null,                 -- {zh, en, vi, id}
  description jsonb,
  cover_url text,
  status text not null default 'draft',-- draft, pending_review, published, hidden
  translation_status jsonb not null default '{}', -- {vi:'needs_review'}
  created_at timestamptz not null default now(),
  constraint products_status_ck check (status in ('draft','pending_review','published','hidden'))
);

create table skus (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id),
  sku_code text unique not null,
  color jsonb,
  width_cm int,
  weight_gsm int,
  composition jsonb,
  unit text not null default 'meter',  -- meter, roll
  moq numeric(12,2) not null default 1,
  lead_time_days int,
  images text[] not null default '{}',
  is_active boolean not null default true
);

-- 出厂价：仅本厂、admin、finance 可读
create table sku_costs (
  sku_id uuid primary key references skus(id),
  factory_price_cny numeric(12,4) not null
);

-- 含税售价：客户通过 v_public_skus 读取；工厂、仓库无权限
create table sku_prices (
  sku_id uuid primary key references skus(id),
  sell_price_usd numeric(12,4) not null,
  updated_at timestamptz not null default now()
);

-- rate 表示 1 USD 等于多少 quote 币种
create table fx_rates (
  id bigserial primary key,
  quote text not null,                 -- CNY, VND, IDR
  rate numeric(18,6) not null,
  effective_at timestamptz not null default now()
);
create index fx_rates_quote_time_idx on fx_rates (quote, effective_at desc);

create unique index pricing_rules_scope_uk on pricing_rules (
  coalesce(factory_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(category, '')
);

create index products_factory_idx on products (factory_id);
create index skus_product_idx on skus (product_id);

create or replace function recompute_sell_price(p_sku uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_cost numeric; v_fx numeric; v_markup numeric; v_factory uuid; v_cat text;
begin
  select c.factory_price_cny, p.factory_id, p.category
    into v_cost, v_factory, v_cat
  from sku_costs c join skus s on s.id = c.sku_id
  join products p on p.id = s.product_id where c.sku_id = p_sku;
  select rate into v_fx from fx_rates where quote = 'CNY'
    order by effective_at desc limit 1;
  if v_cost is null then
    raise exception 'sku_cost_missing: sku % has no row in sku_costs', p_sku;
  end if;
  if v_fx is null then
    raise exception 'fx_rate_missing: no CNY rate in fx_rates';
  end if;
  select coalesce(
    (select markup_rate from pricing_rules where factory_id = v_factory and category = v_cat),
    (select markup_rate from pricing_rules where factory_id = v_factory and category is null),
    (select markup_rate from pricing_rules where factory_id is null and category = v_cat),
    (select markup_rate from pricing_rules where factory_id is null and category is null),
    0.12) into v_markup;
  insert into sku_prices (sku_id, sell_price_usd)
  values (p_sku, round(v_cost / v_fx * (1 + v_markup), 4))
  on conflict (sku_id) do update
    set sell_price_usd = excluded.sell_price_usd, updated_at = now();
end $$;

-- 不对客户端开放；管理员“重算价格”与自动重算触发器在 T08 中以 fn_* 包装后调用
revoke execute on function recompute_sell_price(uuid) from public, anon, authenticated;

-- 公开视图：以视图所有者身份执行（绕过底表 RLS），只输出公开字段。
-- 不含任何成本、加价、联系方式字段；输出 factory_code，不输出内部 factory_id（E37）。
create view v_public_factories as
  select id, code, name, intro, capacity, certifications, cover_url
  from factories where is_public;

create view v_public_skus as
  select s.id, s.product_id, s.sku_code, s.color, s.width_cm, s.weight_gsm,
         s.composition, s.unit, s.moq, s.lead_time_days, s.images,
         pr.sell_price_usd, f.code as factory_code, p.category, p.name as product_name
  from skus s
  join products p on p.id = s.product_id and p.status = 'published'
  join factories f on f.id = p.factory_id and f.is_public
  join sku_prices pr on pr.sku_id = s.id
  where s.is_active;

grant select on v_public_factories, v_public_skus to anon, authenticated;

-- 审计挂载
create trigger audit_sku_costs after insert or update or delete on sku_costs
  for each row execute function fn_audit();
create trigger audit_fx_rates after insert or update or delete on fx_rates
  for each row execute function fn_audit();

alter table products enable row level security;
alter table skus enable row level security;
alter table sku_costs enable row level security;
alter table sku_prices enable row level security;
alter table fx_rates enable row level security;
