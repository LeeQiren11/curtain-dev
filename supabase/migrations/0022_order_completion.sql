-- =====================================================================
-- 0022_order_completion.sql  订单收尾与质检返工（2026-12-03 负责人要求“没做完的赶紧完善”）
--
--   1. 订单完成（8.3、T15）：orders.delivered_at（状态变为 delivered 时自动记录）；
--      客户确认收货 fn_customer_confirm_received；送达满 auto_complete_days 天自动完成 fn_auto_complete_orders（定时任务，service_role）。
--      订单完成后，关联订单全部完成的分单置为 closed。
--   2. 质检不合格返工（T12，8.2）：fn_factory_rework 把本厂 qc_failed 的分单改回 in_production，工厂重新生产后再发货。
--   3. 凭证超时未审提醒（9.4 payment_review_overdue）：fn_overdue_payment_reviews 列出超过 review_reminder_hours 的待审凭证（service_role）。
--
-- 回退：drop function fn_customer_confirm_received, fn_auto_complete_orders, fn_factory_rework,
--       fn_overdue_payment_reviews, fn_complete_order, fn_orders_mark_delivered;
--       drop trigger trg_orders_mark_delivered on orders; alter table orders drop column delivered_at, completed_at;
-- =====================================================================

alter table orders add column if not exists delivered_at timestamptz;
alter table orders add column if not exists completed_at timestamptz;
update orders set delivered_at = now() where status = 'delivered' and delivered_at is null;

create or replace function public.fn_orders_mark_delivered() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    new.delivered_at := coalesce(new.delivered_at, now());
  end if;
  return new;
end $$;
drop trigger if exists trg_orders_mark_delivered on orders;
create trigger trg_orders_mark_delivered before update of status on orders
  for each row execute function fn_orders_mark_delivered();

-- 内部：完成一个订单并关闭可关闭的分单（调用方负责权限）
create or replace function public.fn_complete_order(p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update orders set status = 'completed', completed_at = now() where id = p_order_id and status = 'delivered';
  if not found then raise exception 'order_state_invalid'; end if;
  update sub_orders so set status = 'closed'
  where so.id in (select sub_order_id from sub_order_links where order_id = p_order_id)
    and so.status = 'batched'
    and not exists (select 1 from sub_order_links l join orders o on o.id = l.order_id
                    where l.sub_order_id = so.id and o.status <> 'completed');
end $$;
revoke execute on function fn_complete_order(uuid) from public, anon, authenticated;

-- 客户确认收货：只能确认本人的、已送达的订单
create or replace function public.fn_customer_confirm_received(p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'forbidden_role'; end if;
  if not exists (select 1 from orders where id = p_order_id and customer_id = auth.uid()) then
    raise exception 'order_not_found';
  end if;
  perform fn_complete_order(p_order_id);
end $$;
revoke execute on function fn_customer_confirm_received(uuid) from public, anon;
grant execute on function fn_customer_confirm_received(uuid) to authenticated;

-- 定时任务：送达满 auto_complete_days 天自动完成（仅 service_role）
create or replace function public.fn_auto_complete_orders() returns int
language plpgsql security definer set search_path = public as $$
declare
  v_days numeric := coalesce(fn_setting_numeric('auto_complete_days'), 7);
  v_id uuid;
  v_n int := 0;
begin
  for v_id in select id from orders where status = 'delivered'
                and coalesce(delivered_at, now()) <= now() - make_interval(days => v_days::int)
  loop
    perform fn_complete_order(v_id);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function fn_auto_complete_orders() from public, anon, authenticated;

-- 工厂返工：质检不合格的本厂分单回到生产中
create or replace function public.fn_factory_rework(p_sub_order_id uuid) returns void
language sql security definer set search_path = public as $$
  select fn_factory_transition(p_sub_order_id, 'qc_failed', 'in_production')
$$;
revoke execute on function fn_factory_rework(uuid) from public, anon;
grant execute on function fn_factory_rework(uuid) to authenticated;

-- 定时任务：超时未审核的付款凭证（仅 service_role，用于提醒管理员）
create or replace function public.fn_overdue_payment_reviews()
returns table (reference_code text, order_no text, country_code text, amount_usd numeric, submitted_at timestamptz)
language sql security definer set search_path = public stable as $$
  select p.reference_code, o.order_no, o.country_code, p.amount_usd, p.submitted_at
  from payments p join orders o on o.id = p.order_id
  where p.status = 'submitted'
    and p.submitted_at <= now() - make_interval(hours => coalesce(fn_setting_numeric('review_reminder_hours'), 24)::int)
  order by p.submitted_at
  limit 200
$$;
revoke execute on function fn_overdue_payment_reviews() from public, anon, authenticated;
