-- =====================================================================
-- 0013_customer_book.sql
-- 客服代客下单的支撑：客户地址簿 + 客户检索 + 客户 360
--
-- 背景（负责人 2026-12-02）：客户通常通过聊天软件联系客服报需求，客服在网页代下单。
-- 客户信息（收货地址、公司、邮箱）填一次要能复用；找客户只要输几个字。
--
-- 设计取舍：
--   * 地址簿独立成表，不塞进 profiles——一个客户可以有多地址，且历史订单要留快照；
--     orders.consignee 仍是下单当时的快照，不随地址簿变化。
--   * 检索与 360 都走 security definer 函数：客服需要跨表聚合，但必须自己按
--     负责国家过滤（函数内 bypass RLS，所以国家过滤写在函数里，不依赖策略）。
--   * 不改 profiles 的可见性策略，客户档案不直接开放给客服查表。
-- =====================================================================

create table customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references profiles(id) on delete cascade,
  label text,                              -- 例如「胡志明仓库」「公司前台」
  consignee jsonb not null,                -- 结构与 orders.consignee 相同
  is_default boolean not null default false,
  created_by uuid references profiles(id), -- 客服代建时记录
  created_at timestamptz not null default now()
);
create index customer_addresses_customer_idx on customer_addresses (customer_id, created_at desc);

-- 同一客户最多一个默认地址
create unique index customer_addresses_one_default
  on customer_addresses (customer_id) where is_default;

alter table customer_addresses enable row level security;

-- 客户读自己的地址；客服/管理员由函数代查（不直接开策略，避免越权）
create policy customer_addresses_select_own on customer_addresses for select
  using (customer_id = auth.uid() or auth_role() in ('admin', 'finance'));

-- ---------------------------------------------------------------------
-- 客户检索（客服代下单时用）：按姓名/公司/电话模糊匹配，并带上历史规模
-- ---------------------------------------------------------------------
create or replace function public.fn_cs_search_customers(p_query text)
returns table (
  id uuid,
  full_name text,
  company text,
  phone text,
  country_code text,
  order_count bigint,
  total_usd numeric,
  total_meters numeric
)
language plpgsql security definer set search_path = public as $$
declare
  v_role user_role := auth_role();
  v_q text := coalesce(trim(p_query), '');
begin
  if v_role not in ('cs', 'cs_lead', 'admin') then
    raise exception 'forbidden_role';
  end if;

  return query
  select p.id,
         p.full_name,
         p.company,
         p.phone,
         p.country_code,
         count(o.id)::bigint as order_count,
         coalesce(sum(o.total_usd) filter (where o.status <> 'cancelled'), 0)::numeric as total_usd,
         coalesce((
           select sum(oi.qty)
           from order_items oi
           join skus s on s.id = oi.sku_id
           join orders o2 on o2.id = oi.order_id
           where o2.customer_id = p.id and s.unit = 'meter' and o2.status <> 'cancelled'
         ), 0)::numeric as total_meters
  from profiles p
  left join orders o on o.customer_id = p.id
  where p.role = 'customer'
    -- 客服只能搜自己负责国家的客户；管理员不限
    and (v_role = 'admin' or p.country_code = any (fn_auth_agent_countries()))
    and (
      v_q = ''
      or p.full_name ilike '%' || v_q || '%'
      or p.company ilike '%' || v_q || '%'
      or p.phone ilike '%' || v_q || '%'
      or p.id::text = v_q
    )
  group by p.id
  order by count(o.id) desc, p.full_name
  limit 20;
end $$;

-- ---------------------------------------------------------------------
-- 客户 360：客服咨询时一屏看到下了多少单、多少金额、多少米、买过什么
-- ---------------------------------------------------------------------
create or replace function public.fn_customer_360(p_customer_id uuid)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_role user_role := auth_role();
  v_country text;
  v_result jsonb;
begin
  if v_role not in ('cs', 'cs_lead', 'admin') then
    raise exception 'forbidden_role';
  end if;

  select country_code into v_country from profiles where id = p_customer_id and role = 'customer';
  if v_country is null then
    raise exception 'customer_not_found';
  end if;
  if v_role <> 'admin' and not (v_country = any (fn_auth_agent_countries())) then
    raise exception 'forbidden_role';
  end if;

  select jsonb_build_object(
    'order_count', (select count(*) from orders where customer_id = p_customer_id and status <> 'cancelled'),
    'total_usd',   (select coalesce(sum(total_usd), 0) from orders where customer_id = p_customer_id and status <> 'cancelled'),
    'total_meters', (
      select coalesce(sum(oi.qty), 0)
      from order_items oi
      join skus s on s.id = oi.sku_id
      join orders o on o.id = oi.order_id
      where o.customer_id = p_customer_id and s.unit = 'meter' and o.status <> 'cancelled'
    ),
    'products', coalesce((
      select jsonb_agg(row_to_json(t))
      from (
        select s.sku_code,
               coalesce(p2.name->>'zh', p2.name->>'en') as product_name,
               sum(oi.qty) as qty,
               s.unit
        from order_items oi
        join skus s on s.id = oi.sku_id
        join products p2 on p2.id = s.product_id
        join orders o on o.id = oi.order_id
        where o.customer_id = p_customer_id and o.status <> 'cancelled'
        group by s.sku_code, p2.name, s.unit
        order by sum(oi.qty) desc
        limit 10
      ) t
    ), '[]'::jsonb),
    'last_order_at', (select max(created_at) from orders where customer_id = p_customer_id)
  ) into v_result;

  return v_result;
end $$;

-- ---------------------------------------------------------------------
-- 地址簿读写（客服代客维护）
-- ---------------------------------------------------------------------
create or replace function public.fn_save_customer_address(
  p_customer_id uuid,
  p_consignee jsonb,
  p_label text default null,
  p_is_default boolean default false
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_role user_role := auth_role();
  v_country text;
  v_id uuid;
begin
  if v_role not in ('cs', 'cs_lead', 'admin') then raise exception 'forbidden_role'; end if;

  select country_code into v_country from profiles where id = p_customer_id and role = 'customer';
  if v_country is null then raise exception 'customer_not_found'; end if;
  if v_role <> 'admin' and not (v_country = any (fn_auth_agent_countries())) then
    raise exception 'forbidden_role';
  end if;

  if p_consignee is null
     or coalesce(trim(p_consignee->>'name'), '') = ''
     or coalesce(trim(p_consignee->>'phone'), '') = ''
     or coalesce(trim(p_consignee->>'address'), '') = '' then
    raise exception 'consignee_invalid';
  end if;

  if p_is_default then
    update customer_addresses set is_default = false where customer_id = p_customer_id and is_default;
  end if;

  insert into customer_addresses (customer_id, label, consignee, is_default, created_by)
  values (p_customer_id, nullif(trim(p_label), ''), p_consignee, p_is_default, auth.uid())
  returning id into v_id;

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- SKU 检索（客服代下单时选货）。客服按策略读不到 skus，因此走 definer 函数，
-- 只暴露下单必需的字段：编号、名称、单位、起订量、当前售价。不暴露出厂价与加价率。
-- ---------------------------------------------------------------------
create or replace function public.fn_cs_search_skus(p_query text)
returns table (
  sku_id uuid,
  sku_code text,
  product_name text,
  unit text,
  moq numeric,
  sell_price_usd numeric
)
language plpgsql security definer set search_path = public as $$
declare
  v_role user_role := auth_role();
  v_q text := coalesce(trim(p_query), '');
begin
  if v_role not in ('cs', 'cs_lead', 'admin') then
    raise exception 'forbidden_role';
  end if;

  return query
  select s.id, s.sku_code,
         coalesce(p.name->>'zh', p.name->>'en') as product_name,
         s.unit, s.moq,
         coalesce(sp.sell_price_usd, 0)::numeric as sell_price_usd
  from skus s
  join products p on p.id = s.product_id
  left join sku_prices sp on sp.sku_id = s.id
  where p.status = 'published'
    and (v_q = '' or s.sku_code ilike '%' || v_q || '%' or p.name->>'zh' ilike '%' || v_q || '%' or p.name->>'en' ilike '%' || v_q || '%')
  order by s.sku_code
  limit 20;
end $$;

revoke all on function public.fn_cs_search_customers(text) from public, anon;
revoke all on function public.fn_customer_360(uuid) from public, anon;
revoke all on function public.fn_save_customer_address(uuid, jsonb, text, boolean) from public, anon;
revoke all on function public.fn_cs_search_skus(text) from public, anon;
grant execute on function public.fn_cs_search_customers(text) to authenticated;
grant execute on function public.fn_customer_360(uuid) to authenticated;
grant execute on function public.fn_save_customer_address(uuid, jsonb, text, boolean) to authenticated;
grant execute on function public.fn_cs_search_skus(text) to authenticated;
