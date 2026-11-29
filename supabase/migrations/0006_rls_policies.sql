-- =====================================================================
-- 0006_rls_policies.sql  行级安全策略（手册 5、6.4、13.4、13.6、16.1；任务 T03）
-- 原则：没有明确策略就是拒绝（第 5 章第 1 条）。
--       视图 v_public_*、v_warehouse_pick 以所有者身份执行，不受本文件影响，
--       它们各自在视图定义中限定输出字段或调用者角色。
-- 写入：orders、payments、sub_orders 无任何角色的直接写策略（0003 已 revoke），
--       状态变更只能经 fn_* 函数（任务 T09–T13 实现）。
-- 回退说明：逐条 drop policy；辅助函数 drop function fn_auth_agent_countries、
--       fn_order_visible、fn_parcel_visible_to_customer、fn_batch_has_customer_parcel。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 辅助函数。security definer 使其在策略内部读取数据时不受调用者 RLS 影响，
-- 避免策略之间的递归引用。只读，不返回任何手册禁止角色看到的字段。
-- ---------------------------------------------------------------------
create or replace function public.fn_auth_agent_countries() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select agent_countries from profiles where id = auth.uid() and is_active),
    '{}'::text[])
$$;

-- 订单可见性（6.4、8.1、16.1）
--   客户：本人订单；财务、管理员：全部；
--   客服、客服主管：已确认付款状态（first_confirmed、balance_review、fully_paid）的订单，
--                   或本人代客创建的订单。普通客服额外限定本人负责国家。
create or replace function public.fn_order_visible(p_order_id uuid) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  o record;
  r user_role := auth_role();
  uid uuid := auth.uid();
begin
  if uid is null then return false; end if;
  select customer_id, country_code, payment_state, created_by into o
    from orders where id = p_order_id;
  if not found then return false; end if;
  if o.customer_id = uid then return true; end if;
  if r in ('admin', 'finance') then return true; end if;
  if r in ('cs', 'cs_lead') then
    if o.payment_state in ('first_confirmed', 'balance_review', 'fully_paid')
       or o.created_by = uid then
      return r = 'cs_lead' or o.country_code = any (fn_auth_agent_countries());
    end if;
  end if;
  return false;
end $$;

-- 客户可见的包裹（13.4）：本人订单；包裹已绑定贴片（gps_attached 或 delivered）；
-- 所属批次已进入 in_transit（含之后的 dest_customs、delivered）。
create or replace function public.fn_parcel_visible_to_customer(p_parcel_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from parcels p
    join shipment_batches b on b.id = p.batch_id
    join orders o on o.id = p.order_id
    where p.id = p_parcel_id
      and o.customer_id = auth.uid()
      and p.status in ('gps_attached', 'delivered')
      and b.status in ('in_transit', 'dest_customs', 'delivered')
  )
$$;

-- 客户可见的批次报关节点（13.6）：客户只能读自己订单所在批次的节点。
create or replace function public.fn_batch_has_customer_parcel(p_batch_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from parcels p join orders o on o.id = p.order_id
    where p.batch_id = p_batch_id and o.customer_id = auth.uid()
  )
$$;

-- 执行权限。策略表达式以调用者身份执行，因此匿名角色也必须能调用这些函数，
-- 否则匿名查询会得到“permission denied”而不是空结果（本地用 pgTAP 验证时发现）。
-- 这些函数对未登录用户返回 null 或 false，不泄露任何数据。
grant execute on function auth_role(), auth_factory_id() to anon;
revoke execute on function fn_auth_agent_countries(), fn_order_visible(uuid),
  fn_parcel_visible_to_customer(uuid), fn_batch_has_customer_parcel(uuid) from public;
grant execute on function fn_auth_agent_countries(), fn_order_visible(uuid),
  fn_parcel_visible_to_customer(uuid), fn_batch_has_customer_parcel(uuid) to anon, authenticated;

-- =====================================================================
-- 公共配置表：所有人可读（公开字段）；仅管理员可写（第 5 章第 4 条）
-- =====================================================================
create policy countries_public_read on countries for select using (true);
create policy countries_admin_write on countries for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

create policy locales_public_read on locales for select using (true);
create policy locales_admin_write on locales for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

create policy contact_channels_public_read on contact_channels for select
  using (enabled);
create policy contact_channels_admin_write on contact_channels for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

-- =====================================================================
-- 用户资料（第 5 章、15.1 T04）
-- 用户可读写本人行，但 role、factory_id、is_active 由 fn_protect_profile_fields 拦截
-- =====================================================================
create policy profiles_select_self on profiles for select
  using (id = auth.uid());
create policy profiles_update_self on profiles for update
  using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_select_admin on profiles for select
  using (auth_role() = 'admin');
create policy profiles_admin_write on profiles for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
-- 客服可读本人负责国家内的客户资料（12.5 客户资料区块）；客服主管可读全部
create policy profiles_select_cs_customers on profiles for select using (
  role = 'customer' and auth_role() in ('cs', 'cs_lead') and (
    auth_role() = 'cs_lead' or country_code = any (fn_auth_agent_countries())
  )
);

-- =====================================================================
-- 厂家（6.1、第 1.1 节）
-- 厂家账号只能读本厂行；客户读厂家只能经 v_public_factories
-- =====================================================================
create policy factories_select_own on factories for select
  using (id = auth_factory_id());
create policy factories_select_internal on factories for select
  using (auth_role() in ('admin', 'finance'));
create policy factories_admin_write on factories for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

create policy factory_private_internal on factory_private for select
  using (auth_role() in ('admin', 'finance'));
create policy factory_private_admin_write on factory_private for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

-- 加价规则：管理员读写；财务可读（第 16.1 节“售价与加价率”财务列为可读）
create policy pricing_rules_read on pricing_rules for select
  using (auth_role() in ('admin', 'finance'));
create policy pricing_rules_admin_write on pricing_rules for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

create policy app_settings_admin on app_settings for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

-- 审计日志：仅管理员可读。无 update、delete 策略，且 0001 已 revoke
create policy audit_logs_admin_read on audit_logs for select
  using (auth_role() = 'admin');

-- =====================================================================
-- 产品与价格（6.1）
-- 成本 sku_costs 只对本厂、财务、管理员可见；售价 sku_prices 对客服与财务可见，工厂无权限
-- =====================================================================
create policy products_select_own on products for select
  using (factory_id = auth_factory_id());
create policy products_select_admin on products for select
  using (auth_role() = 'admin');

create policy skus_select_own on skus for select using (
  exists (select 1 from products p
          where p.id = skus.product_id and p.factory_id = auth_factory_id())
);
create policy skus_select_admin on skus for select
  using (auth_role() = 'admin');

create policy sku_costs_select_own on sku_costs for select using (
  exists (select 1 from skus s join products p on p.id = s.product_id
          where s.id = sku_costs.sku_id and p.factory_id = auth_factory_id())
);
create policy sku_costs_select_internal on sku_costs for select
  using (auth_role() in ('admin', 'finance'));

create policy sku_prices_select_internal on sku_prices for select
  using (auth_role() in ('admin', 'finance', 'cs', 'cs_lead'));

create policy fx_rates_read on fx_rates for select
  using (auth_role() in ('admin', 'finance'));
create policy fx_rates_admin_write on fx_rates for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

-- =====================================================================
-- 支付账户（9.1）：登录用户可读启用中的账户；财务与管理员可读全部
-- =====================================================================
create policy payment_accounts_read on payment_accounts for select using (
  (is_active and auth.uid() is not null) or auth_role() in ('admin', 'finance')
);
create policy payment_accounts_admin_write on payment_accounts for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

-- =====================================================================
-- 订单（6.4、16.1）：读取经 fn_order_visible 统一判定；无写策略
-- =====================================================================
create policy orders_select_visible on orders for select
  using (fn_order_visible(id));

create policy order_items_select_visible on order_items for select
  using (fn_order_visible(order_id));

-- 付款单（16.1）：客户只看本人订单的付款；财务、管理员全部可读；客服不可见
create policy payments_select on payments for select using (
  auth_role() in ('admin', 'finance')
  or exists (select 1 from orders o
             where o.id = payments.order_id and o.customer_id = auth.uid())
);

-- =====================================================================
-- 仓库、备货单、结算（6.2、6.3、16.1）
-- =====================================================================
create policy warehouses_select on warehouses for select
  using (auth_role() in ('warehouse', 'admin'));

create policy sub_orders_select_factory on sub_orders for select
  using (factory_id = auth_factory_id());
create policy sub_orders_select_internal on sub_orders for select
  using (auth_role() in ('admin', 'finance', 'warehouse'));

-- 备货单明细：跟随备货单的可见性（sub_orders 的策略在调用者身份下生效）
create policy sub_order_items_select on sub_order_items for select using (
  exists (select 1 from sub_orders so where so.id = sub_order_items.sub_order_id)
);

-- 备货单与订单对应（6.4、16.1 第 6 条）：仅管理员与财务可读。
-- 仓库只能经 v_warehouse_pick 看到拼货所需的对应关系；工厂永远读不到
create policy sub_order_links_internal on sub_order_links for select
  using (auth_role() in ('admin', 'finance'));

create policy settlements_select_factory on settlements for select
  using (factory_id = auth_factory_id());
create policy settlements_select_internal on settlements for select
  using (auth_role() in ('admin', 'finance'));

create policy warehouse_receipts_select on warehouse_receipts for select
  using (auth_role() in ('warehouse', 'admin'));

-- =====================================================================
-- 批次、包裹、GPS、轨迹、报关（6.3、13.4、13.6）
-- 客户只能看到经 fn_parcel_visible_to_customer 判定的包裹与轨迹
-- =====================================================================
create policy shipment_batches_select_internal on shipment_batches for select
  using (auth_role() in ('admin', 'finance', 'warehouse'));
create policy shipment_batches_select_customer on shipment_batches for select using (
  exists (select 1 from parcels p
          where p.batch_id = shipment_batches.id
            and fn_parcel_visible_to_customer(p.id))
);

create policy parcels_select_internal on parcels for select
  using (auth_role() in ('admin', 'warehouse'));
create policy parcels_select_customer on parcels for select
  using (fn_parcel_visible_to_customer(id));

create policy gps_tags_select_internal on gps_tags for select
  using (auth_role() in ('admin', 'warehouse'));

create policy tracking_points_select_internal on tracking_points for select
  using (auth_role() in ('admin', 'warehouse'));
create policy tracking_points_select_customer on tracking_points for select using (
  exists (select 1 from parcels p
          where p.gps_tag_id = tracking_points.tag_id
            and fn_parcel_visible_to_customer(p.id))
);

create policy customs_docs_select_internal on customs_docs for select
  using (auth_role() in ('admin', 'warehouse'));

create policy customs_events_select_internal on customs_events for select
  using (auth_role() in ('admin', 'warehouse'));
create policy customs_events_select_customer on customs_events for select
  using (fn_batch_has_customer_parcel(batch_id));

-- =====================================================================
-- 客服（6.5、12、16.1）
-- =====================================================================
create policy leads_select on leads for select using (
  customer_id = auth.uid()
  or auth_role() = 'cs_lead'
  or (auth_role() = 'cs' and country_code = any (fn_auth_agent_countries()))
);

create policy quotes_select on quotes for select using (
  customer_id = auth.uid()
  or created_by = auth.uid()
  or auth_role() = 'cs_lead'
  or (auth_role() = 'cs' and exists (
        select 1 from leads l
        where l.id = quotes.lead_id and l.country_code = any (fn_auth_agent_countries())))
);

-- 报价明细跟随报价单的可见性
create policy quote_items_select on quote_items for select using (
  exists (select 1 from quotes q where q.id = quote_items.quote_id)
);

create policy follow_ups_select on follow_ups for select using (
  assignee = auth.uid() or auth_role() in ('cs_lead', 'admin')
);

create policy chat_links_select on chat_links for select using (
  auth_role() = 'cs_lead'
  or (auth_role() = 'cs' and country_code = any (fn_auth_agent_countries()))
);

-- 翻译留痕含客户原文，仅客服主管与管理员可读（12.4）
create policy message_translations_select on message_translations for select
  using (auth_role() in ('cs_lead', 'admin'));

create policy translation_settings_select on translation_settings for select
  using (auth_role() in ('cs', 'cs_lead', 'admin'));
create policy translation_settings_admin_write on translation_settings for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

create policy canned_responses_select on canned_responses for select
  using (auth_role() in ('cs', 'cs_lead', 'admin'));

create policy discount_policies_admin on discount_policies for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
