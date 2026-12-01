-- =====================================================================
-- 0012_shipment_events.sql
-- 人工物流进度（替代 GPS 追踪）
--
-- 负责人决定（2026-12-02）：GPS 模块暂时取消，改由客服手工登记物流节点。
-- 设计取舍：
--   * 不改 parcels/batches 的状态机——那是仓库作业的字段，语义不同；
--   * 新增一张只追加的事件表，客户看到的就是"按时间排的事件流"；
--   * 写入走 security definer 函数（与 0009/0010 一致），表本身不开 INSERT 策略；
--   * 读取复用 fn_order_visible，客户只看自己订单，客服按负责国家看。
-- 节点顺序即业务顺序：备货 → 打包 → 中国段发货 → 出口报关 → 装柜 → 离港 →
-- 海运中 → 到港 → 目的港清关 → 派送中 → 已签收。
-- =====================================================================

create table shipment_events (
  id bigserial primary key,
  order_id uuid not null references orders(id) on delete cascade,
  node text not null check (node in (
    'preparing', 'packing', 'dispatched_cn', 'export_customs', 'loading',
    'departed', 'in_transit', 'arrived', 'dest_customs', 'out_for_delivery', 'delivered'
  )),
  occurred_at timestamptz not null default now(),
  note text,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create index shipment_events_order_idx on shipment_events (order_id, occurred_at desc);

alter table shipment_events enable row level security;

create policy shipment_events_select_visible on shipment_events for select
  using (fn_order_visible(order_id));

-- ---------------------------------------------------------------------
-- 登记一个物流节点（客服 / 仓库 / 管理员）
-- ---------------------------------------------------------------------
create or replace function public.fn_add_shipment_event(
  p_order_id uuid,
  p_node text,
  p_occurred_at timestamptz,
  p_note text default null
) returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_id bigint;
begin
  if auth_role() not in ('cs', 'cs_lead', 'warehouse', 'admin') then
    raise exception 'forbidden_role';
  end if;
  if p_node not in ('preparing', 'packing', 'dispatched_cn', 'export_customs', 'loading',
                    'departed', 'in_transit', 'arrived', 'dest_customs', 'out_for_delivery', 'delivered') then
    raise exception 'shipment_node_invalid';
  end if;
  if p_occurred_at is null then
    raise exception 'occurred_at_required';
  end if;
  -- 时间不能在未来（手工录入最常见的错误：把计划时间当发生时间）
  if p_occurred_at > now() + interval '1 hour' then
    raise exception 'occurred_at_in_future';
  end if;

  if not exists (select 1 from orders o where o.id = p_order_id) then
    raise exception 'order_not_found';
  end if;
  -- 客服只能给负责国家的订单登记；仓库与管理员不受限（与 fn_order_visible 保持一致）
  if not fn_order_visible(p_order_id) then
    raise exception 'forbidden_role';
  end if;

  insert into shipment_events (order_id, node, occurred_at, note, created_by)
  values (p_order_id, p_node, p_occurred_at, nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;

  return v_id;
end $$;

revoke all on function public.fn_add_shipment_event(uuid, text, timestamptz, text) from public, anon;
grant execute on function public.fn_add_shipment_event(uuid, text, timestamptz, text) to authenticated;
