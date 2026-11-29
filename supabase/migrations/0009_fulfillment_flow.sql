-- =====================================================================
-- 0009_fulfillment_flow.sql  工厂接单与发货、仓库收货与放行、拼货、GPS 绑定、批次与报关、
--                            产品与厂家资料审核（手册 7.4、8.2、8.3、13.2、13.6；T07A、T12–T14、T17A）
-- 原则同 0008：金额与状态只经本文件函数变更；函数第一步校验角色与当前状态。
-- 回退说明：drop function 本文件全部函数与触发器；drop sequence batch_no_seq, parcel_label_seq。
-- =====================================================================

create sequence if not exists batch_no_seq;
create sequence if not exists parcel_label_seq;

-- ---------------------------------------------------------------------
-- 内部：备货单转换为“可放行”（8.2 fn_wh_release 的内部调用方式）
-- 门槛：对应订单 payment_state 必须为 fully_paid，否则报“尾款未确认”，状态保持 received。
-- ---------------------------------------------------------------------
create or replace function public.fn_release_sub_order(p_sub_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
  v_payment payment_state;
begin
  select so.status into v_status from sub_orders so where so.id = p_sub_order_id for update;
  if not found then raise exception 'sub_order_not_found'; end if;
  if v_status <> 'received' then raise exception 'sub_order_state_invalid'; end if;

  select o.payment_state into v_payment
  from sub_order_links l join orders o on o.id = l.order_id
  where l.sub_order_id = p_sub_order_id;
  if v_payment is distinct from 'fully_paid' then raise exception 'balance_not_confirmed'; end if;

  update sub_orders set status = 'ready_for_batch' where id = p_sub_order_id;
end $$;

-- 尾款或全款确认为 fully_paid 时，对已验收合格的备货单自动放行（8.2 系统内部调用）
create or replace function public.fn_on_order_fully_paid() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_sub uuid;
begin
  for v_sub in
    select l.sub_order_id from sub_order_links l
    join sub_orders so on so.id = l.sub_order_id
    where l.order_id = new.id and so.status = 'received'
  loop
    perform fn_release_sub_order(v_sub);
  end loop;
  return new;
end $$;

drop trigger if exists orders_on_fully_paid on orders;
create trigger orders_on_fully_paid
  after update of payment_state on orders
  for each row
  when (new.payment_state = 'fully_paid' and old.payment_state is distinct from new.payment_state)
  execute function fn_on_order_fully_paid();

-- ---------------------------------------------------------------------
-- 工厂端：接单、开始生产、发货（8.2、E18）
-- ---------------------------------------------------------------------
create or replace function public.fn_factory_transition(p_sub_order_id uuid, p_from text, p_to text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  if auth_role() <> 'factory' then raise exception 'forbidden_role'; end if;
  select status into v_status from sub_orders
  where id = p_sub_order_id and factory_id = auth_factory_id() for update;
  if not found then raise exception 'sub_order_not_found'; end if;   -- 不区分“不存在”与“不属于本厂”，避免泄露
  if v_status <> p_from then raise exception 'sub_order_state_invalid'; end if;
  update sub_orders set status = p_to where id = p_sub_order_id;
end $$;

create or replace function public.fn_factory_accept(p_sub_order_id uuid) returns void
language sql security definer set search_path = public as $$
  select fn_factory_transition(p_sub_order_id, 'dispatched', 'accepted')
$$;

create or replace function public.fn_factory_start(p_sub_order_id uuid) returns void
language sql security definer set search_path = public as $$
  select fn_factory_transition(p_sub_order_id, 'accepted', 'in_production')
$$;

create or replace function public.fn_factory_ship(
  p_sub_order_id uuid,
  p_carrier text,
  p_tracking_no text,
  p_expected_arrival date
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_carrier), '') = '' or coalesce(trim(p_tracking_no), '') = '' then
    raise exception 'shipping_info_required';
  end if;
  if p_expected_arrival is null or p_expected_arrival < current_date then
    raise exception 'expected_arrival_invalid';
  end if;
  if auth_role() <> 'factory' then raise exception 'forbidden_role'; end if;
  if not exists (select 1 from sub_orders where id = p_sub_order_id and factory_id = auth_factory_id()) then
    raise exception 'sub_order_not_found';
  end if;
  update sub_orders set status = 'shipped_to_warehouse',
                        domestic_carrier = p_carrier,
                        domestic_tracking_no = p_tracking_no,
                        expected_arrival_date = p_expected_arrival
  where id = p_sub_order_id and status = 'in_production';
  if not found then raise exception 'sub_order_state_invalid'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 仓库端：收货验收（8.2）
-- 必须至少一张照片、填重量与体积；合格进入 received 并生成工厂应付（settlements）；不合格进入 qc_failed。
-- ---------------------------------------------------------------------
create or replace function public.fn_wh_receive(
  p_sub_order_id uuid,
  p_cartons int,
  p_weight_kg numeric,
  p_volume_cbm numeric,
  p_photos text[],
  p_qc_result text,
  p_note text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_status text;
  v_factory uuid;
  v_amount numeric;
begin
  if auth_role() <> 'warehouse' then raise exception 'forbidden_role'; end if;
  if p_qc_result not in ('pass', 'fail') then raise exception 'qc_result_invalid'; end if;
  if p_photos is null or coalesce(array_length(p_photos, 1), 0) < 1 then raise exception 'photos_required'; end if;
  if p_weight_kg is null or p_weight_kg <= 0 or p_volume_cbm is null or p_volume_cbm <= 0 then
    raise exception 'measure_required';
  end if;

  select status, factory_id into v_status, v_factory from sub_orders where id = p_sub_order_id for update;
  if not found then raise exception 'sub_order_not_found'; end if;
  if v_status <> 'shipped_to_warehouse' then raise exception 'sub_order_state_invalid'; end if;

  insert into warehouse_receipts (sub_order_id, received_by, cartons, weight_kg, volume_cbm, photos, qc_result, note)
  values (p_sub_order_id, v_uid, p_cartons, p_weight_kg, p_volume_cbm, p_photos, p_qc_result, p_note);

  if p_qc_result = 'pass' then
    update sub_orders set status = 'received' where id = p_sub_order_id;
    -- 工厂应付：派单时的出厂价快照 × 数量（8.2）
    select coalesce(sum(qty * factory_price_cny), 0) into v_amount
    from sub_order_items where sub_order_id = p_sub_order_id;
    insert into settlements (factory_id, sub_order_id, amount_cny, status)
    values (v_factory, p_sub_order_id, v_amount, 'payable');
  else
    update sub_orders set status = 'qc_failed' where id = p_sub_order_id;
  end if;
end $$;

-- 仓库端：放行（8.2 fn_wh_release）。仅仓库与管理员；系统内部放行见 fn_on_order_fully_paid。
create or replace function public.fn_wh_release(p_sub_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;
  perform fn_release_sub_order(p_sub_order_id);
end $$;

-- ---------------------------------------------------------------------
-- 仓库端：建批次、拼货、绑定 GPS（8.2、13.2、E14、E20）
-- ---------------------------------------------------------------------
create or replace function public.fn_wh_create_batch(
  p_mode text,
  p_dest_country text,
  p_container_no text,
  p_bl_no text,
  p_etd date,
  p_eta date
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;
  if p_mode not in ('sea_lcl', 'sea_fcl', 'air', 'road') then raise exception 'mode_invalid'; end if;
  if not exists (select 1 from countries where code = p_dest_country and enabled) then
    raise exception 'country_not_open';
  end if;
  insert into shipment_batches (batch_no, mode, container_no, bl_no, dest_country, status, etd, eta)
  values ('BT' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' || lpad(nextval('batch_no_seq')::text, 4, '0'),
          p_mode, p_container_no, p_bl_no, p_dest_country, 'packing', p_etd, p_eta)
  returning id into v_id;
  return v_id;
end $$;

-- 拼货：备货单加入批次。同一订单在同一批次共用一个包裹（6.3）。
create or replace function public.fn_wh_add_to_batch(p_sub_order_id uuid, p_batch_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
  v_batch shipment_batches%rowtype;
  v_order orders%rowtype;
  v_parcel uuid;
  v_cartons int;
  v_weight numeric;
  v_volume numeric;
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

  select coalesce(sum(cartons), 0), coalesce(sum(weight_kg), 0), coalesce(sum(volume_cbm), 0)
    into v_cartons, v_weight, v_volume
  from warehouse_receipts where sub_order_id = p_sub_order_id;

  update parcels set cartons = coalesce(cartons, 0) + v_cartons,
                     weight_kg = coalesce(weight_kg, 0) + v_weight,
                     volume_cbm = coalesce(volume_cbm, 0) + v_volume
  where id = v_parcel;

  update sub_orders set status = 'batched' where id = p_sub_order_id;
end $$;

-- 绑定 GPS 贴片（13.2）：贴片须存在且为 in_stock；绑定后包裹 gps_attached；
-- 批次内全部包裹绑定完成后，批次才变 gps_attached（E20）。照片要求上传，此处记录到审计日志。
create or replace function public.fn_wh_bind_gps(p_parcel_id uuid, p_tag_code text, p_photo_url text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_parcel parcels%rowtype;
  v_batch_status text;
  v_tag gps_tags%rowtype;
begin
  if auth_role() <> 'warehouse' then raise exception 'forbidden_role'; end if;
  if coalesce(trim(p_photo_url), '') = '' then raise exception 'photo_required'; end if;

  select * into v_parcel from parcels where id = p_parcel_id for update;
  if not found then raise exception 'parcel_not_found'; end if;
  if v_parcel.status <> 'packing' then raise exception 'parcel_already_bound'; end if;

  select status into v_batch_status from shipment_batches where id = v_parcel.batch_id for update;
  if v_batch_status <> 'packing' then raise exception 'batch_closed'; end if;

  select * into v_tag from gps_tags where tag_code = p_tag_code for update;
  if not found then raise exception 'gps_tag_unknown'; end if;
  if v_tag.status <> 'in_stock' then raise exception 'gps_tag_in_use'; end if;

  update gps_tags set status = 'bound', bound_parcel_id = p_parcel_id, activated_at = now()
  where id = v_tag.id;
  update parcels set gps_tag_id = v_tag.id, status = 'gps_attached' where id = p_parcel_id;

  insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
  values (v_uid, 'warehouse', 'gps_photo', 'parcels', p_parcel_id::text,
          jsonb_build_object('tag_id', v_tag.id, 'photo_url', p_photo_url));

  if not exists (select 1 from parcels where batch_id = v_parcel.batch_id and status = 'packing') then
    update shipment_batches set status = 'gps_attached' where id = v_parcel.batch_id;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 报关节点（13.6、E15）：节点与批次状态的对应关系
--   pending_export  → export_customs（进入出口报关时自动登记）
--   exported        → export_customs（报关申报完成后登记）
--   released        → export_customs（登记后才能进入 in_transit）
--   dest_clearing   → dest_customs （进入目的港清关时自动登记）
--   cleared         → dest_customs （登记后才能进入 delivered）
-- ---------------------------------------------------------------------
create or replace function public.fn_wh_customs_event(
  p_batch_id uuid,
  p_node text,
  p_occurred_at timestamptz,
  p_note text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
  v_needed text;
begin
  if auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;
  if p_node not in ('exported', 'released', 'cleared') then raise exception 'customs_node_invalid'; end if;
  if p_occurred_at is null then raise exception 'occurred_at_required'; end if;

  select status into v_status from shipment_batches where id = p_batch_id for update;
  if not found then raise exception 'batch_not_found'; end if;

  v_needed := case p_node when 'exported' then 'export_customs'
                          when 'released' then 'export_customs'
                          else 'dest_customs' end;
  if v_status <> v_needed then raise exception 'batch_state_invalid'; end if;

  -- 顺序约束：exported 之后才能 released；cleared 必须已登记 dest_clearing
  if p_node = 'released' and not exists (select 1 from customs_events where batch_id = p_batch_id and node = 'exported') then
    raise exception 'customs_order_invalid';
  end if;
  if p_node = 'cleared' and not exists (select 1 from customs_events where batch_id = p_batch_id and node = 'dest_clearing') then
    raise exception 'customs_order_invalid';
  end if;

  if exists (select 1 from customs_events where batch_id = p_batch_id and node = p_node) then
    raise exception 'customs_node_exists';   -- 每个批次每个节点只登记一次（13.6）
  end if;
  insert into customs_events (batch_id, node, occurred_at, note, created_by)
  values (p_batch_id, p_node, p_occurred_at, p_note, auth.uid());
end $$;

-- 批次状态推进（8.3）。每一步的前置条件与自动登记的报关节点见上表。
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
    -- 订单发运：其全部备货单均已拼货，且包裹所在批次已进入 in_transit（8.3）
    update orders set status = 'shipped'
    where status = 'in_fulfillment'
      and id in (select order_id from parcels where batch_id = p_batch_id)
      and not exists (
        select 1 from sub_order_links l join sub_orders so on so.id = l.sub_order_id
        where l.order_id = orders.id and so.status not in ('batched', 'closed'));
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
-- 产品提交（7.4、T07A）：工厂保存并提交审核；状态为 pending_review；工厂不能自行发布。
-- p_skus 元素：{id?, sku_code, color, width_cm, weight_gsm, composition, unit, moq, lead_time_days,
--              images, factory_price_cny}。出厂价写入 sku_costs，不进入 skus。
-- 名称须有中文（zh 必填，7.4 第 1 条）。翻译草稿由应用层在提交后调用 lib/translate 生成（T17A）。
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
begin
  if auth_role() <> 'factory' then raise exception 'forbidden_role'; end if;
  if coalesce(trim(p_category), '') = '' then raise exception 'category_required'; end if;
  if p_name is null or coalesce(trim(p_name->>'zh'), '') = '' then raise exception 'name_zh_required'; end if;
  if p_skus is null or jsonb_typeof(p_skus) <> 'array' or jsonb_array_length(p_skus) = 0 then
    raise exception 'sku_required';
  end if;

  if p_product_id is null then
    insert into products (factory_id, category, name, description, cover_url, status)
    values (v_factory, p_category, p_name, p_description, p_cover_url, 'pending_review')
    returning id into v_id;
  else
    select id into v_id from products where id = p_product_id and factory_id = v_factory for update;
    if not found then raise exception 'product_not_found'; end if;
    update products set category = p_category, name = p_name, description = p_description,
                        cover_url = p_cover_url, status = 'pending_review'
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

-- 管理员审核发布（7.4、T17A）：待审核 → 已发布（发布时重算售价，缺出厂价或汇率即报错）；或隐藏。
create or replace function public.fn_admin_publish_product(p_product_id uuid, p_action text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
  v_sku uuid;
begin
  if auth_role() <> 'admin' then raise exception 'forbidden_role'; end if;
  select status into v_status from products where id = p_product_id for update;
  if not found then raise exception 'product_not_found'; end if;

  if p_action = 'publish' then
    if v_status <> 'pending_review' then raise exception 'product_state_invalid'; end if;
    -- 管理员已校对译文（7.4 第 3 条），译文状态记为已校对
    update products set status = 'published',
                        translation_status = jsonb_build_object('en', 'reviewed', 'vi', 'reviewed', 'id', 'reviewed')
    where id = p_product_id;
    for v_sku in select id from skus where product_id = p_product_id loop
      perform recompute_sell_price(v_sku);
    end loop;
  elsif p_action = 'hide' then
    if v_status not in ('published', 'pending_review') then raise exception 'product_state_invalid'; end if;
    update products set status = 'hidden' where id = p_product_id;
  else
    raise exception 'action_invalid';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 厂家资料（7.4、T07A、T17A）：工厂提交草稿，管理员审核后写入公开字段。
-- ---------------------------------------------------------------------
create or replace function public.fn_factory_submit_profile(
  p_name jsonb,
  p_intro jsonb,
  p_capacity jsonb,
  p_certifications jsonb,
  p_cover_url text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth_role() <> 'factory' then raise exception 'forbidden_role'; end if;
  if p_name is null or coalesce(trim(p_name->>'zh'), '') = '' then raise exception 'name_zh_required'; end if;
  update factories set
    profile_draft = jsonb_build_object('name', p_name, 'intro', p_intro, 'capacity', p_capacity,
                                       'certifications', p_certifications, 'cover_url', p_cover_url),
    profile_status = 'pending_review'
  where id = auth_factory_id();
end $$;

create or replace function public.fn_admin_review_profile(
  p_factory_id uuid,
  p_approve boolean,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_draft jsonb;
  v_status text;
begin
  if auth_role() <> 'admin' then raise exception 'forbidden_role'; end if;
  select profile_draft, profile_status into v_draft, v_status from factories where id = p_factory_id for update;
  if not found then raise exception 'factory_not_found'; end if;
  if v_status <> 'pending_review' then raise exception 'profile_not_pending'; end if;

  if p_approve then
    update factories set
      name = v_draft->'name', intro = v_draft->'intro', capacity = v_draft->'capacity',
      certifications = v_draft->'certifications', cover_url = v_draft->>'cover_url',
      profile_draft = null, profile_status = 'approved'
    where id = p_factory_id;
  else
    if coalesce(trim(p_reason), '') = '' then raise exception 'reject_reason_required'; end if;
    update factories set profile_draft = null, profile_status = 'approved' where id = p_factory_id;
    insert into audit_logs (actor, actor_role, action, table_name, record_id, after)
    values (auth.uid(), 'admin', 'profile_rejected', 'factories', p_factory_id::text,
            jsonb_build_object('reason', p_reason));
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 执行权限
-- ---------------------------------------------------------------------
revoke all on function fn_release_sub_order(uuid) from public, anon, authenticated;
revoke all on function fn_on_order_fully_paid() from public, anon, authenticated;
revoke all on function fn_factory_transition(uuid, text, text) from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'fn_factory_accept(uuid)', 'fn_factory_start(uuid)',
    'fn_factory_ship(uuid, text, text, date)',
    'fn_wh_receive(uuid, int, numeric, numeric, text[], text, text)',
    'fn_wh_release(uuid)',
    'fn_wh_create_batch(text, text, text, text, date, date)',
    'fn_wh_add_to_batch(uuid, uuid)',
    'fn_wh_bind_gps(uuid, text, text)',
    'fn_wh_customs_event(uuid, text, timestamptz, text)',
    'fn_wh_advance_batch(uuid, text)',
    'fn_factory_submit_product(uuid, text, jsonb, jsonb, text, jsonb)',
    'fn_admin_publish_product(uuid, text)',
    'fn_factory_submit_profile(jsonb, jsonb, jsonb, jsonb, text)',
    'fn_admin_review_profile(uuid, boolean, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
