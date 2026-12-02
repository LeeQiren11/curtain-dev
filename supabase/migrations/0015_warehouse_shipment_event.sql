-- =====================================================================
-- 0015_warehouse_shipment_event.sql  仓库可登记物流事件（修正 fn_add_shipment_event）
--
-- 背景：0012 的 fn_add_shipment_event 注释写「登记一个物流节点（客服 / 仓库 /
--   管理员）」，角色检查也确实允许 warehouse；但其后的 fn_order_visible 只把
--   customer / admin / finance / cs / cs_lead 视为可见角色，漏掉了 warehouse，
--   导致 warehouse 实际走到 fn_order_visible 返回 false 被 forbidden_role 拒绝。
--
-- 修法（只放行登记，不扩大订单可见性）：
--   只让 fn_add_shipment_event 对 warehouse、admin 跳过 fn_order_visible 检查，
--   cs / cs_lead 仍走 fn_order_visible（负责国家 / 已付款）。fn_order_visible
--   本身不改——仓库仍然读不到订单，保持 0014 的匿名代号设计不变。
--
-- 回退：重新执行 0012 的 fn_add_shipment_event 定义即可（create or replace 回退）。
-- =====================================================================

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
  -- 未登录/禁用账号的 auth_role() 为 null，`null not in (...)` 结果也是 null，须显式拒绝
  if auth_role() is null or auth_role() not in ('cs', 'cs_lead', 'warehouse', 'admin') then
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
  -- 客服（含主管）仍需订单可见性检查（负责国家 / 已付款）；仓库与管理员不受限，
  -- 不经过 fn_order_visible，避免把 warehouse 纳入订单可见角色、扩大其读取权限。
  if auth_role() in ('cs', 'cs_lead') and not fn_order_visible(p_order_id) then
    raise exception 'forbidden_role';
  end if;

  insert into shipment_events (order_id, node, occurred_at, note, created_by)
  values (p_order_id, p_node, p_occurred_at, nullif(trim(p_note), ''), auth.uid())
  returning id into v_id;

  return v_id;
end $$;
