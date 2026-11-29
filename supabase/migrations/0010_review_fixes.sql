-- =====================================================================
-- 0010_review_fixes.sql  对照手册 V1.1 核对 0001–0009 后的修正（2026-11-28）
-- 逐项对应：
--   R1  profiles 本人可改字段白名单（D5，第 5 章）：非管理员只能改 full_name、company、phone、
--       country_code、locale；agent_languages、agent_countries 不再可自改（原先客服可自扩负责国家）。
--   R2  fn_setting_numeric 收回 authenticated 执行权（16.1 专项：app_settings 只有 admin 可读）。
--   R3  尾款付款单在定金确认后才对客户可见（9.3 第 2 条）。
--   R4  收款账户只对客户、客服、财务、管理员可读（1.1 / 16.1：工厂、仓库对付款信息一律拒绝）。
--   R5  工厂可读本厂备货单对应的送货仓库（1.1：工厂能看到“送货仓库”）。
--   R6  财务可读客户资料、产品与 SKU（16.1 财务行：客户信息、其他工厂数据 可读）。
--   R7  客户轨迹只显示批次出库（进入 in_transit）之后的点（13.4 仓库保护、6.3）。
--   R8  fn_submit_payment 校验凭证文件已存在于 Storage，且文件名中的哈希与 proof_hash 一致（9.2）。
--   R9  fn_factory_submit_product 提交后 translation_status 标记为 needs_review（7.4、T17A 验收）。
--   R10 fn_wh_add_to_batch 只累计合格验收记录的件数、重量、体积（8.2，验收不合格后重收时不重复计算）。
--   R11 订单 shipped 条件补齐“其包裹所在批次都已进入 in_transit”（8.3、E27）。
--   R12 fn_dispatch_order 缺出厂价时明确报错 sku_cost_missing，不再静默漏掉明细（6.2、E38 口径）。
--   R13 加价规则、CNY 汇率、出厂价变更后自动重算已发布 SKU 的售价（6.1 规则、T08 验收、D8）。
-- 回退说明：本文件只做 create or replace / drop policy + create policy / 新增触发器与索引；
--   回退时按 0006、0008、0009 中的原定义重建对应函数与策略，drop 本文件新增的触发器、
--   fn_batch_departed_at、fn_trg_reprice_* 与 audit_logs_table_record_idx。
-- =====================================================================

-- ---------------------------------------------------------------------
-- R1 profiles 字段白名单
-- ---------------------------------------------------------------------
create or replace function public.fn_protect_profile_fields() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth_role() is distinct from 'admin'::user_role then
    -- 第 5 章：role、factory_id、is_active 不能自改；
    -- 客服负责的语言与国家由管理员分配（决定 RLS 可见范围），同样不能自改。
    if new.id is distinct from old.id
       or new.role is distinct from old.role
       or new.factory_id is distinct from old.factory_id
       or new.is_active is distinct from old.is_active
       or new.agent_languages is distinct from old.agent_languages
       or new.agent_countries is distinct from old.agent_countries
       or new.created_at is distinct from old.created_at then
      raise exception 'forbidden_profile_field';
    end if;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- R2 app_settings 只有 admin 可读：其他函数均为 security definer，不需要调用者有执行权
-- ---------------------------------------------------------------------
revoke all on function fn_setting_numeric(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- R3 付款单可见性
-- ---------------------------------------------------------------------
drop policy if exists payments_select on payments;
create policy payments_select on payments for select using (
  auth_role() in ('admin', 'finance')
  or exists (
    select 1 from orders o
    where o.id = payments.order_id
      and o.customer_id = auth.uid()
      and (payments.kind <> 'balance'
           or o.payment_state in ('first_confirmed', 'balance_review', 'fully_paid'))
  )
);

-- ---------------------------------------------------------------------
-- R4 收款账户
-- ---------------------------------------------------------------------
drop policy if exists payment_accounts_read on payment_accounts;
create policy payment_accounts_read on payment_accounts for select using (
  (is_active and auth_role() in ('customer', 'cs', 'cs_lead'))
  or auth_role() in ('admin', 'finance')
);

-- ---------------------------------------------------------------------
-- R5 工厂读送货仓库
-- ---------------------------------------------------------------------
create policy warehouses_select_factory on warehouses for select using (
  exists (select 1 from sub_orders so
          where so.warehouse_id = warehouses.id and so.factory_id = auth_factory_id())
);

-- ---------------------------------------------------------------------
-- R6 财务读取范围
-- ---------------------------------------------------------------------
create policy profiles_select_finance on profiles for select
  using (auth_role() = 'finance');
create policy products_select_finance on products for select
  using (auth_role() = 'finance');
create policy skus_select_finance on skus for select
  using (auth_role() = 'finance');

-- ---------------------------------------------------------------------
-- R7 客户轨迹：出库前的点不展示
-- 出库时间 = 批次首次进入 in_transit 的时间，取自审计日志（0007 已对 shipment_batches 挂审计，
-- audit_logs 只允许追加，因此该时间不可被篡改）。不新增字段。
-- 只对“该批次里有本人包裹”的调用者返回时间，其余返回 null。
-- ---------------------------------------------------------------------
create index if not exists audit_logs_table_record_idx on audit_logs (table_name, record_id);

create or replace function public.fn_batch_departed_at(p_batch_id uuid) returns timestamptz
language sql stable security definer set search_path = public as $$
  select min(a.at)
  from audit_logs a
  where a.table_name = 'shipment_batches'
    and a.record_id = p_batch_id::text
    and a.after->>'status' = 'in_transit'
    and exists (select 1 from parcels p join orders o on o.id = p.order_id
                where p.batch_id = p_batch_id and o.customer_id = auth.uid())
$$;
revoke all on function fn_batch_departed_at(uuid) from public;
grant execute on function fn_batch_departed_at(uuid) to anon, authenticated;

drop policy if exists tracking_points_select_customer on tracking_points;
create policy tracking_points_select_customer on tracking_points for select using (
  exists (select 1 from parcels p
          where p.gps_tag_id = tracking_points.tag_id
            and fn_parcel_visible_to_customer(p.id)
            and tracking_points.recorded_at >= fn_batch_departed_at(p.batch_id))
);
-- TODO(question) F2：仓库围栏（经纬度与半径）字段未定义，围栏内的点暂由应用层 toCustomerTrack 过滤（传空数组）。

-- ---------------------------------------------------------------------
-- R8 fn_submit_payment：凭证文件必须已存在于 Storage（9.2）
-- 上传接口 /api/upload 的存储路径为 <上传者 uid>/<YYYY-MM>/<sha256>.<ext>，
-- 因此要求：对象位于 payment-proofs 桶；路径第一段是本次提交人；文件名中的哈希等于 proof_hash。
-- 其余逻辑与 0008 相同。
-- ---------------------------------------------------------------------
create or replace function public.fn_submit_payment(
  p_payment_id uuid,
  p_account_id uuid,
  p_proof_url text,
  p_proof_hash text,
  p_paid_amount numeric,
  p_paid_at timestamptz,
  p_note text
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  p payments%rowtype;
  o orders%rowtype;
  v_acc payment_accounts%rowtype;
  v_dup uuid;
  v_ok boolean;
  v_new_state payment_state;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if v_role not in ('customer', 'cs', 'cs_lead') then raise exception 'forbidden_role'; end if;

  select * into p from payments where id = p_payment_id for update;
  if not found then raise exception 'payment_not_found'; end if;
  select * into o from orders where id = p.order_id for update;

  if o.customer_id = v_uid and v_role = 'customer' then
    null;  -- 客户本人
  elsif v_role in ('cs', 'cs_lead') and o.created_by = v_uid then
    -- 客服只能代传自己代客创建的订单，且必须填备注（E22、9.6 第 10 条）
    if coalesce(trim(p_note), '') = '' then raise exception 'submit_note_required'; end if;
    if v_role = 'cs' and not (o.country_code = any (fn_auth_agent_countries())) then
      raise exception 'country_not_allowed';
    end if;
  else
    raise exception 'forbidden_role';
  end if;

  if o.status = 'cancelled' then raise exception 'order_cancelled'; end if;
  if p.status not in ('pending', 'rejected', 'partial') then raise exception 'payment_state_invalid'; end if;

  if p.kind in ('full', 'deposit') then
    v_ok := (p.status in ('pending', 'rejected') and o.payment_state = 'unpaid')
         or (p.status = 'partial' and o.payment_state = 'first_review');
  else
    v_ok := (p.status in ('pending', 'rejected') and o.payment_state = 'first_confirmed')
         or (p.status = 'partial' and o.payment_state = 'balance_review');
  end if;
  if not v_ok then raise exception 'payment_state_invalid'; end if;

  select * into v_acc from payment_accounts where id = p_account_id and is_active;
  if not found or v_acc.country_code <> o.country_code then raise exception 'account_invalid'; end if;

  if coalesce(p_proof_url, '') = '' or coalesce(p_proof_hash, '') = '' or length(p_proof_hash) < 16 then
    raise exception 'proof_required';
  end if;
  if not exists (
    select 1 from storage.objects so
    where so.bucket_id = 'payment-proofs'
      and so.name = p_proof_url
      and split_part(so.name, '/', 1) = v_uid::text
      and split_part(split_part(so.name, '/', 3), '.', 1) = p_proof_hash
  ) then
    raise exception 'proof_not_found';
  end if;
  if p_paid_amount is not null and p_paid_amount <= 0 then raise exception 'paid_amount_invalid'; end if;

  select id into v_dup from payments where proof_hash = p_proof_hash and id <> p.id limit 1;
  if v_dup is not null then
    insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
    values (v_uid, v_role, 'proof_duplicate', 'payments', p.id::text,
            jsonb_build_object('matched_payment_id', v_dup));
    return jsonb_build_object('ok', false, 'code', 'proof_duplicate');
  end if;

  update payments set
    status = 'submitted',
    account_id = p_account_id,
    account_snapshot = to_jsonb(v_acc),
    proof_url = p_proof_url,
    proof_hash = p_proof_hash,
    paid_amount = p_paid_amount,
    paid_at = coalesce(p_paid_at, now()),
    submitted_by = v_uid,
    submitted_at = now(),
    submit_note = p_note,
    reviewed_by = null,
    reviewed_at = null,
    reject_reason = null
  where id = p.id;

  if p.kind in ('full', 'deposit') then
    v_new_state := 'first_review';
    update orders set payment_state = v_new_state, status = 'payment_review' where id = o.id;
  else
    v_new_state := 'balance_review';
    update orders set payment_state = v_new_state where id = o.id;
  end if;

  return jsonb_build_object('ok', true, 'payment_id', p.id, 'payment_state', v_new_state);
end $$;

-- ---------------------------------------------------------------------
-- R9 产品提交：译文标记为待校对（7.4）
-- ---------------------------------------------------------------------
create or replace function public.fn_factory_submit_product(
  p_product_id uuid,
  p_category text,
  p_name jsonb,
  p_description jsonb,
  p_cover_url text,
  p_skus jsonb
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_factory uuid := auth_factory_id();
  v_id uuid;
  v_item jsonb;
  v_sku uuid;
  v_tr constant jsonb := '{"en":"needs_review","vi":"needs_review","id":"needs_review"}';
begin
  if auth_role() <> 'factory' then raise exception 'forbidden_role'; end if;
  if coalesce(trim(p_category), '') = '' then raise exception 'category_required'; end if;
  if p_name is null or coalesce(trim(p_name->>'zh'), '') = '' then raise exception 'name_zh_required'; end if;
  if p_skus is null or jsonb_typeof(p_skus) <> 'array' or jsonb_array_length(p_skus) = 0 then
    raise exception 'sku_required';
  end if;

  if p_product_id is null then
    insert into products (factory_id, category, name, description, cover_url, status, translation_status)
    values (v_factory, p_category, p_name, p_description, p_cover_url, 'pending_review', v_tr)
    returning id into v_id;
  else
    select id into v_id from products where id = p_product_id and factory_id = v_factory for update;
    if not found then raise exception 'product_not_found'; end if;
    update products set category = p_category, name = p_name, description = p_description,
                        cover_url = p_cover_url, status = 'pending_review', translation_status = v_tr
    where id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(p_skus) loop
    if coalesce(trim(v_item->>'sku_code'), '') = '' then raise exception 'sku_code_required'; end if;
    if (v_item->>'moq')::numeric is null or (v_item->>'moq')::numeric <= 0 then raise exception 'moq_invalid'; end if;
    if (v_item->>'factory_price_cny')::numeric is null or (v_item->>'factory_price_cny')::numeric <= 0 then
      raise exception 'factory_price_invalid';
    end if;

    if v_item->>'id' is not null then
      select s.id into v_sku from skus s where s.id = (v_item->>'id')::uuid and s.product_id = v_id;
      if not found then raise exception 'sku_not_found'; end if;
      update skus set sku_code = v_item->>'sku_code', color = v_item->'color',
                      width_cm = (v_item->>'width_cm')::int, weight_gsm = (v_item->>'weight_gsm')::int,
                      composition = v_item->'composition', unit = coalesce(v_item->>'unit', 'meter'),
                      moq = (v_item->>'moq')::numeric, lead_time_days = (v_item->>'lead_time_days')::int,
                      images = coalesce(array(select jsonb_array_elements_text(v_item->'images')), '{}')
      where id = v_sku;
    else
      insert into skus (product_id, sku_code, color, width_cm, weight_gsm, composition, unit, moq, lead_time_days, images)
      values (v_id, v_item->>'sku_code', v_item->'color',
              (v_item->>'width_cm')::int, (v_item->>'weight_gsm')::int, v_item->'composition',
              coalesce(v_item->>'unit', 'meter'), (v_item->>'moq')::numeric, (v_item->>'lead_time_days')::int,
              coalesce(array(select jsonb_array_elements_text(v_item->'images')), '{}'))
      returning id into v_sku;
    end if;

    insert into sku_costs (sku_id, factory_price_cny) values (v_sku, (v_item->>'factory_price_cny')::numeric)
    on conflict (sku_id) do update set factory_price_cny = excluded.factory_price_cny;
  end loop;

  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- R10 拼货：只累计最近一次合格验收的数据
-- ---------------------------------------------------------------------
create or replace function public.fn_wh_add_to_batch(p_sub_order_id uuid, p_batch_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
  v_batch shipment_batches%rowtype;
  v_order orders%rowtype;
  v_parcel uuid;
  v_cartons int := 0;
  v_weight numeric := 0;
  v_volume numeric := 0;
begin
  if auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;

  select status into v_status from sub_orders where id = p_sub_order_id for update;
  if not found then raise exception 'sub_order_not_found'; end if;
  if v_status <> 'ready_for_batch' then raise exception 'sub_order_state_invalid'; end if;

  select * into v_batch from shipment_batches where id = p_batch_id for update;
  if not found then raise exception 'batch_not_found'; end if;
  if v_batch.status <> 'packing' then raise exception 'batch_closed'; end if;

  select o.* into v_order from sub_order_links l join orders o on o.id = l.order_id
  where l.sub_order_id = p_sub_order_id;
  if v_order.country_code <> v_batch.dest_country then raise exception 'batch_country_mismatch'; end if;

  select id into v_parcel from parcels where batch_id = p_batch_id and order_id = v_order.id;
  if v_parcel is null then
    insert into parcels (batch_id, order_id, label_no, status)
    values (p_batch_id, v_order.id,
            'PK' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' || lpad(nextval('parcel_label_seq')::text, 5, '0'),
            'packing')
    returning id into v_parcel;
  end if;

  select coalesce(cartons, 0), coalesce(weight_kg, 0), coalesce(volume_cbm, 0)
    into v_cartons, v_weight, v_volume
  from warehouse_receipts
  where sub_order_id = p_sub_order_id and qc_result = 'pass'
  order by received_at desc, id desc
  limit 1;

  update parcels set cartons = coalesce(cartons, 0) + coalesce(v_cartons, 0),
                     weight_kg = coalesce(weight_kg, 0) + coalesce(v_weight, 0),
                     volume_cbm = coalesce(volume_cbm, 0) + coalesce(v_volume, 0)
  where id = v_parcel;

  update sub_orders set status = 'batched' where id = p_sub_order_id;
end $$;

-- ---------------------------------------------------------------------
-- R11 批次推进：订单 shipped 须其全部包裹所在批次都已进入 in_transit
-- ---------------------------------------------------------------------
create or replace function public.fn_wh_advance_batch(p_batch_id uuid, p_to text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_from text;
begin
  if auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;
  select status into v_from from shipment_batches where id = p_batch_id for update;
  if not found then raise exception 'batch_not_found'; end if;

  if (v_from, p_to) not in (('gps_attached', 'export_customs'), ('export_customs', 'in_transit'),
                            ('in_transit', 'dest_customs'), ('dest_customs', 'delivered')) then
    raise exception 'batch_transition_invalid';
  end if;

  if p_to = 'export_customs' then
    insert into customs_events (batch_id, node, occurred_at, created_by)
    values (p_batch_id, 'pending_export', now(), auth.uid())
    on conflict (batch_id, node) do nothing;
  elsif p_to = 'in_transit' then
    if not exists (select 1 from customs_events where batch_id = p_batch_id and node = 'released') then
      raise exception 'customs_not_released';
    end if;
  elsif p_to = 'dest_customs' then
    insert into customs_events (batch_id, node, occurred_at, created_by)
    values (p_batch_id, 'dest_clearing', now(), auth.uid())
    on conflict (batch_id, node) do nothing;
  elsif p_to = 'delivered' then
    if not exists (select 1 from customs_events where batch_id = p_batch_id and node = 'cleared') then
      raise exception 'customs_not_cleared';
    end if;
  end if;

  update shipment_batches set status = p_to where id = p_batch_id;

  if p_to = 'in_transit' then
    -- 8.3：订单的全部备货单均已 batched，且其包裹所在批次都已进入 in_transit（含之后）
    update orders set status = 'shipped'
    where status = 'in_fulfillment'
      and id in (select order_id from parcels where batch_id = p_batch_id)
      and not exists (
        select 1 from sub_order_links l join sub_orders so on so.id = l.sub_order_id
        where l.order_id = orders.id and so.status not in ('batched', 'closed'))
      and not exists (
        select 1 from parcels p2 join shipment_batches b2 on b2.id = p2.batch_id
        where p2.order_id = orders.id and b2.status not in ('in_transit', 'dest_customs', 'delivered'));
  end if;

  if p_to = 'delivered' then
    update parcels set status = 'delivered' where batch_id = p_batch_id;
    update orders set status = 'delivered'
    where status = 'shipped'
      and id in (select order_id from parcels where batch_id = p_batch_id)
      and not exists (select 1 from parcels p where p.order_id = orders.id and p.status <> 'delivered');
  end if;
end $$;

-- ---------------------------------------------------------------------
-- R12 拆单：缺出厂价明确报错
-- ---------------------------------------------------------------------
create or replace function public.fn_dispatch_order(p_order_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_factory uuid;
  v_warehouse uuid;
  v_sub uuid;
  v_lead int;
  v_count int := 0;
begin
  if exists (select 1 from sub_order_links where order_id = p_order_id) then
    return 0;
  end if;

  -- 每条订单明细都必须有出厂价，否则备货单会漏掉明细
  if exists (select 1 from order_items oi left join sku_costs c on c.sku_id = oi.sku_id
             where oi.order_id = p_order_id and c.sku_id is null) then
    raise exception 'sku_cost_missing';
  end if;

  -- 仓库占位：取第一个仓库（TODO(question) Q9：按国家或品类分配仓库的规则待确认）
  select id into v_warehouse from warehouses order by code limit 1;
  if v_warehouse is null then
    raise exception 'warehouse_missing';
  end if;

  for v_factory in
    select distinct p.factory_id
    from order_items oi
    join skus s on s.id = oi.sku_id
    join products p on p.id = s.product_id
    where oi.order_id = p_order_id
  loop
    select coalesce(max(s.lead_time_days), 30) into v_lead
    from order_items oi
    join skus s on s.id = oi.sku_id
    join products p on p.id = s.product_id
    where oi.order_id = p_order_id and p.factory_id = v_factory;

    insert into sub_orders (ref_no, factory_id, warehouse_id, status, due_date)
    values (
      'FO' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' || lpad(nextval('sub_order_ref_seq')::text, 4, '0'),
      v_factory, v_warehouse, 'dispatched', current_date + v_lead
    )
    returning id into v_sub;

    insert into sub_order_items (sub_order_id, sku_id, qty, factory_price_cny)
    select v_sub, oi.sku_id, oi.qty, c.factory_price_cny
    from order_items oi
    join skus s on s.id = oi.sku_id
    join products p on p.id = s.product_id
    join sku_costs c on c.sku_id = oi.sku_id
    where oi.order_id = p_order_id and p.factory_id = v_factory;

    insert into sub_order_links (sub_order_id, order_id) values (v_sub, p_order_id);
    v_count := v_count + 1;
  end loop;

  return v_count;
end $$;

-- ---------------------------------------------------------------------
-- R13 售价自动重算（6.1：sku_costs、pricing_rules、fx_rates 任何变更后重算受影响 SKU）
-- 只重算已发布产品的 SKU：未发布的产品在 fn_admin_publish_product 发布时统一重算。
-- 缺出厂价或 CNY 汇率时 recompute_sell_price 抛出明确错误（E38），整个变更回滚，不会留下空售价。
-- ---------------------------------------------------------------------
create or replace function public.fn_trg_reprice_all() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_sku uuid;
begin
  for v_sku in
    select s.id from skus s
    join products p on p.id = s.product_id and p.status = 'published'
    join sku_costs c on c.sku_id = s.id
  loop
    perform recompute_sell_price(v_sku);
  end loop;
  return null;
end $$;

create or replace function public.fn_trg_reprice_sku() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from skus s join products p on p.id = s.product_id
             where s.id = new.sku_id and p.status = 'published') then
    perform recompute_sell_price(new.sku_id);
  end if;
  return null;
end $$;

drop trigger if exists reprice_on_pricing_rules on pricing_rules;
create trigger reprice_on_pricing_rules
  after insert or update or delete on pricing_rules
  for each statement execute function fn_trg_reprice_all();

drop trigger if exists reprice_on_fx_insert on fx_rates;
create trigger reprice_on_fx_insert
  after insert or update on fx_rates
  for each row when (new.quote = 'CNY') execute function fn_trg_reprice_all();

drop trigger if exists reprice_on_fx_delete on fx_rates;
create trigger reprice_on_fx_delete
  after delete on fx_rates
  for each row when (old.quote = 'CNY') execute function fn_trg_reprice_all();

drop trigger if exists reprice_on_sku_costs on sku_costs;
create trigger reprice_on_sku_costs
  after insert or update on sku_costs
  for each row execute function fn_trg_reprice_sku();

revoke all on function fn_trg_reprice_all(), fn_trg_reprice_sku() from public, anon, authenticated;
