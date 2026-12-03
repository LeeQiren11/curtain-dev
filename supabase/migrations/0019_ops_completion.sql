-- =====================================================================
-- 0019_ops_completion.sql  补齐占位页面所需的数据库部分（2026-12-03 负责人要求“各功能正常”）
--
--   1. 电子图册 catalog_albums（负责人新需求）：工厂/管理员上传 PDF 或图片 → 每页一张图 → 前台翻页电子相册。
--      工厂提交后为 pending_review，管理员审核发布（与产品审核 7.4 同一规则）；前台只读 v_public_albums。
--      公开桶 catalog-albums（PDF 上限 30 MB，图片 10 MB 由上传接口校验）。
--   2. 工厂结算 T13（只读）/T23（对账、付款登记）：settlements 增加付款登记字段；
--      fn_fin_mark_settlements_paid 只允许 finance/admin，把“应付”批量登记为“已付”；v_fin_settlements 给财务列表。
--   3. 报表（第三期 15.3）：fn_fin_report 按国家、工厂、月份汇总收款与毛利，并给出客服绩效（12.6）。
--   4. 出货批次 T14 补全：贴片入库 fn_wh_register_gps_tags、解绑 fn_wh_unbind_gps（13.2 允许出库前解绑重绑）、
--      批次资料 fn_wh_update_batch、单证与装柜照片 fn_wh_add_customs_doc。
--   5. 工厂发货照片 T12（11.2）：sub_orders.shipping_photos + fn_factory_add_shipping_photos。
--   6. T17 报价与代客下单（12.5、12.6）：fn_cs_find_customers、fn_cs_create_quote、fn_cs_cancel_quote、
--      fn_quote_by_token（客户在线查看）、fn_quote_accept（客户下单后关联报价）。
--
-- 函数名不在手册 V1.1 中，属 2026-12-03 负责人授权的补充，已记入 docs/HANDBOOK-REVISIONS.md。
-- 回退：drop 本文件新增的函数、视图与表 catalog_albums；
--       alter table settlements drop column paid_amount_cny, paid_ref, paid_note, paid_by, created_at;
--       alter table sub_orders drop column shipping_photos; alter table quotes drop column note, country_code;
--       恢复 quotes_status_check 之前的状态（无约束）；delete from storage.buckets where id = 'catalog-albums'（需先清空）。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 电子图册
-- ---------------------------------------------------------------------
create table if not exists catalog_albums (
  id uuid primary key default gen_random_uuid(),
  factory_id uuid references factories(id),            -- 为空 = 平台图册（管理员上传）
  category text not null check (category in ('curtain', 'sheer', 'sofa', 'other')),
  title jsonb not null default '{}'::jsonb,
  source text not null check (source in ('pdf', 'images')),
  pdf_url text,                                         -- 原始 PDF（公开地址，可下载）
  pages text[] not null default '{}',                   -- 每页图片的公开地址，顺序即页码
  cover_url text,
  status text not null default 'pending_review'
    check (status in ('pending_review', 'published', 'rejected', 'archived')),
  review_note text,
  sort int not null default 0,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  constraint catalog_albums_pages_check check (coalesce(array_length(pages, 1), 0) between 1 and 300)
);
create index if not exists catalog_albums_public_idx on catalog_albums (status, category, sort);
create index if not exists catalog_albums_factory_idx on catalog_albums (factory_id, created_at desc);

alter table catalog_albums enable row level security;
create policy catalog_albums_select_own on catalog_albums for select
  using (factory_id = auth_factory_id());
create policy catalog_albums_admin on catalog_albums for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
revoke all on catalog_albums from anon;

create trigger audit_catalog_albums after insert or update or delete on catalog_albums
  for each row execute function fn_audit();

-- 前台只读视图：只输出已发布图册与厂家编号（不输出内部 factory_id）
create or replace view v_public_albums as
  select a.id, a.category, a.title, a.source, a.pdf_url, a.pages, a.cover_url,
         coalesce(array_length(a.pages, 1), 0) as page_count,
         f.code as factory_code, a.sort, a.published_at
  from catalog_albums a
  left join factories f on f.id = a.factory_id
  where a.status = 'published' and (a.factory_id is null or f.is_public);
revoke all on v_public_albums from public;
grant select on v_public_albums to anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog-albums', 'catalog-albums', true, 31457280,
        array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;

-- 地址必须是上传接口为当前账号生成的路径：.../catalog-albums/<uid>/...
create or replace function public.fn_album_url_ok(p_url text, p_uid uuid) returns boolean
language sql immutable set search_path = public as $$
  select p_url is not null and position('/catalog-albums/' || p_uid::text || '/' in p_url) > 0
$$;
revoke execute on function fn_album_url_ok(text, uuid) from public, anon, authenticated;

-- 工厂提交（新建或修改本厂图册）→ pending_review；管理员调用时直接发布
create or replace function public.fn_submit_album(
  p_album_id uuid,
  p_category text,
  p_title jsonb,
  p_source text,
  p_pdf_url text,
  p_pages text[],
  p_cover_url text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  v_factory uuid := auth_factory_id();
  v_id uuid;
  v_url text;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if v_role is null or v_role not in ('factory', 'admin') then raise exception 'forbidden_role'; end if;
  if v_role = 'factory' and v_factory is null then raise exception 'forbidden_role'; end if;
  if p_category not in ('curtain', 'sheer', 'sofa', 'other') then raise exception 'category_required'; end if;
  if p_source not in ('pdf', 'images') then raise exception 'invalid_input'; end if;
  if p_title is null or jsonb_typeof(p_title) <> 'object' or coalesce(trim(p_title->>'zh'), '') = '' then
    raise exception 'name_zh_required';
  end if;
  if p_pages is null or coalesce(array_length(p_pages, 1), 0) = 0 then raise exception 'album_pages_required'; end if;
  if array_length(p_pages, 1) > 300 then raise exception 'album_too_many_pages'; end if;
  if p_source = 'pdf' and coalesce(p_pdf_url, '') = '' then raise exception 'album_pdf_required'; end if;

  -- 工厂只能引用本人上传的文件，防止盗用他人文件地址
  if v_role = 'factory' then
    foreach v_url in array p_pages || array[p_pdf_url, p_cover_url] loop
      if v_url is not null and not fn_album_url_ok(v_url, v_uid) then raise exception 'album_file_invalid'; end if;
    end loop;
  end if;

  if p_album_id is null then
    insert into catalog_albums (factory_id, category, title, source, pdf_url, pages, cover_url,
                                status, created_by, published_at)
    values (case when v_role = 'factory' then v_factory else null end,
            p_category, p_title, p_source, p_pdf_url, p_pages, coalesce(p_cover_url, p_pages[1]),
            case when v_role = 'admin' then 'published' else 'pending_review' end,
            v_uid, case when v_role = 'admin' then now() end)
    returning id into v_id;
  else
    update catalog_albums
       set category = p_category, title = p_title, source = p_source, pdf_url = p_pdf_url,
           pages = p_pages, cover_url = coalesce(p_cover_url, p_pages[1]),
           status = case when v_role = 'admin' then 'published' else 'pending_review' end,
           review_note = null, updated_at = now(),
           published_at = case when v_role = 'admin' then now() else null end
     where id = p_album_id
       and (v_role = 'admin' or factory_id = v_factory)
    returning id into v_id;
    if v_id is null then raise exception 'album_not_found'; end if;
  end if;
  return v_id;
end $$;

-- 管理员审核：publish / reject（需原因）/ archive（下架）
create or replace function public.fn_admin_review_album(p_album_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth_role() is null or auth_role() <> 'admin' then raise exception 'forbidden_role'; end if;
  if p_decision not in ('publish', 'reject', 'archive') then raise exception 'decision_invalid'; end if;
  if p_decision = 'reject' and coalesce(trim(p_note), '') = '' then raise exception 'note_required'; end if;
  update catalog_albums
     set status = case p_decision when 'publish' then 'published' when 'reject' then 'rejected' else 'archived' end,
         review_note = p_note,
         published_at = case when p_decision = 'publish' then now() else published_at end,
         updated_at = now()
   where id = p_album_id;
  if not found then raise exception 'album_not_found'; end if;
end $$;

-- 工厂删除本厂未发布的图册（已发布的须由管理员下架）
create or replace function public.fn_factory_delete_album(p_album_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth_role() is null or auth_role() <> 'factory' then raise exception 'forbidden_role'; end if;
  delete from catalog_albums
   where id = p_album_id and factory_id = auth_factory_id() and status <> 'published';
  if not found then raise exception 'album_not_found'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 2) 工厂结算 T13 / T23
-- ---------------------------------------------------------------------
alter table settlements add column if not exists created_at timestamptz not null default now();
alter table settlements add column if not exists paid_amount_cny numeric(14,2);
alter table settlements add column if not exists paid_ref text;
alter table settlements add column if not exists paid_note text;
alter table settlements add column if not exists paid_by uuid references profiles(id);

-- 财务结算列表：应付记录 + 厂家编号 + 备货单号 + 验收时间。视图内限定角色，其他角色结果为空。
create or replace view v_fin_settlements as
  select st.id, st.status, st.amount_cny, st.paid_amount_cny, st.paid_at, st.paid_ref, st.paid_note,
         st.created_at, st.factory_id, f.code as factory_code, f.name as factory_name,
         so.id as sub_order_id, so.ref_no, so.status as sub_order_status,
         (select max(r.received_at) from warehouse_receipts r
           where r.sub_order_id = so.id and r.qc_result = 'pass') as received_at
  from settlements st
  join factories f on f.id = st.factory_id
  join sub_orders so on so.id = st.sub_order_id
  where auth_role() in ('finance', 'admin');
revoke all on v_fin_settlements from public, anon;
grant select on v_fin_settlements to authenticated;

-- 付款登记（T23）：批量把应付记录登记为已付；金额为空则按应付金额；已付的不能重复登记
create or replace function public.fn_fin_mark_settlements_paid(
  p_ids uuid[],
  p_paid_at date,
  p_ref text,
  p_note text default null,
  p_amount_cny numeric default null
) returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
begin
  if auth_role() is null or auth_role() not in ('finance', 'admin') then raise exception 'forbidden_role'; end if;
  if p_ids is null or coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'invalid_input'; end if;
  if p_paid_at is null or p_paid_at > current_date then raise exception 'paid_at_invalid'; end if;
  if coalesce(trim(p_ref), '') = '' then raise exception 'paid_ref_required'; end if;
  if p_amount_cny is not null and (p_amount_cny <= 0 or array_length(p_ids, 1) <> 1) then
    raise exception 'amount_invalid';   -- 指定实付金额只能逐条登记
  end if;
  if exists (select 1 from settlements where id = any (p_ids) and status <> 'payable') then
    raise exception 'settlement_already_paid';
  end if;

  update settlements
     set status = 'paid',
         paid_at = p_paid_at::timestamptz,
         paid_amount_cny = coalesce(p_amount_cny, amount_cny),
         paid_ref = trim(p_ref),
         paid_note = nullif(trim(coalesce(p_note, '')), ''),
         paid_by = auth.uid()
   where id = any (p_ids) and status = 'payable';
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'settlement_not_found'; end if;
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- 3) 报表（第三期）：收款与毛利、客服绩效
--   生效订单 = status 不在 (pending_payment, payment_review, cancelled)
--   收款 USD = 已确认付款 amount_usd + 部分到账按订单锁定汇率折算
--   成本 USD = 备货单出厂价快照（CNY）÷ 当前 CNY 汇率；毛利 = 销售额 − 成本
-- ---------------------------------------------------------------------
create or replace function public.fn_fin_report(p_from date, p_to date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  v_cny numeric;
  v_from timestamptz;
  v_to timestamptz;
  v_out jsonb;
begin
  if auth_role() is null or auth_role() not in ('finance', 'admin') then raise exception 'forbidden_role'; end if;
  if p_from is null or p_to is null or p_from > p_to then raise exception 'invalid_input'; end if;
  if p_to - p_from > 800 then raise exception 'range_too_long'; end if;
  v_from := p_from::timestamptz;
  v_to := (p_to + 1)::timestamptz;
  select rate into v_cny from fx_rates where quote = 'CNY' order by effective_at desc limit 1;

  with ord as (
    select o.id, o.country_code, o.total_usd, o.fx_usd_to_local, date_trunc('month', o.created_at) as m,
           o.status not in ('pending_payment', 'payment_review', 'cancelled') as effective
    from orders o where o.created_at >= v_from and o.created_at < v_to
  ),
  pay as (
    select p.order_id,
           sum(case when p.status = 'approved' then p.amount_usd
                    when p.status = 'partial' and o.fx_usd_to_local > 0 then round(p.actual_amount / o.fx_usd_to_local, 2)
                    else 0 end) as collected_usd
    from payments p join ord o on o.id = p.order_id group by p.order_id
  ),
  cost as (
    select l.order_id, so.factory_id, sum(i.qty * i.factory_price_cny) as cost_cny
    from sub_order_links l
    join ord o on o.id = l.order_id
    join sub_orders so on so.id = l.sub_order_id
    join sub_order_items i on i.sub_order_id = so.id
    group by l.order_id, so.factory_id
  ),
  ocost as (select order_id, sum(cost_cny) as cost_cny from cost group by order_id),
  base as (
    select o.*, coalesce(p.collected_usd, 0) as collected_usd,
           case when o.effective then o.total_usd else 0 end as sales_usd,
           case when o.effective and v_cny > 0 then round(coalesce(c.cost_cny, 0) / v_cny, 2) else 0 end as cost_usd
    from ord o left join pay p on p.order_id = o.id left join ocost c on c.order_id = o.id
  ),
  fsales as (   -- 按工厂：该厂 SKU 的订单行销售额
    select pr.factory_id, sum(oi.line_total_usd) as sales_usd, count(distinct o.id) as orders
    from base o join order_items oi on oi.order_id = o.id
    join skus s on s.id = oi.sku_id join products pr on pr.id = s.product_id
    where o.effective group by pr.factory_id
  ),
  fcost as (select factory_id, sum(cost_cny) as cost_cny from cost group by factory_id),
  fset as (
    select factory_id, sum(amount_cny) filter (where status = 'payable') as payable_cny,
           sum(coalesce(paid_amount_cny, amount_cny)) filter (where status = 'paid') as paid_cny
    from settlements where created_at >= v_from and created_at < v_to group by factory_id
  ),
  agents as (
    select pf.id, pf.full_name, pf.role::text as role from profiles pf where pf.role in ('cs', 'cs_lead')
  ),
  conv as (
    select c.assigned_to, count(*) as conversations,
           avg(extract(epoch from (
             (select min(m.created_at) from chat_messages m where m.conversation_id = c.id and m.sender = 'agent')
             - (select min(m.created_at) from chat_messages m where m.conversation_id = c.id and m.sender = 'visitor')
           )) / 60) as avg_first_reply_min
    from chat_conversations c
    where c.created_at >= v_from and c.created_at < v_to and c.assigned_to is not null
    group by c.assigned_to
  )
  select jsonb_build_object(
    'cny_rate', v_cny,
    'totals', (select jsonb_build_object(
        'orders', count(*) filter (where effective),
        'sales_usd', coalesce(sum(sales_usd), 0),
        'collected_usd', coalesce(sum(collected_usd), 0),
        'cost_usd', coalesce(sum(cost_usd), 0),
        'margin_usd', coalesce(sum(sales_usd) - sum(cost_usd), 0)) from base),
    'by_country', coalesce((select jsonb_agg(r order by r->>'country') from (
        select jsonb_build_object('country', country_code,
          'orders', count(*) filter (where effective),
          'sales_usd', sum(sales_usd), 'collected_usd', sum(collected_usd),
          'cost_usd', sum(cost_usd), 'margin_usd', sum(sales_usd) - sum(cost_usd)) as r
        from base group by country_code) x), '[]'::jsonb),
    'by_month', coalesce((select jsonb_agg(r order by r->>'month') from (
        select jsonb_build_object('month', to_char(m, 'YYYY-MM'),
          'orders', count(*) filter (where effective),
          'sales_usd', sum(sales_usd), 'collected_usd', sum(collected_usd),
          'cost_usd', sum(cost_usd), 'margin_usd', sum(sales_usd) - sum(cost_usd)) as r
        from base group by m) x), '[]'::jsonb),
    'by_factory', coalesce((select jsonb_agg(r order by r->>'factory') from (
        select jsonb_build_object('factory', f.code,
          'orders', coalesce(fs.orders, 0),
          'sales_usd', coalesce(fs.sales_usd, 0),
          'cost_cny', coalesce(fc.cost_cny, 0),
          'cost_usd', case when v_cny > 0 then round(coalesce(fc.cost_cny, 0) / v_cny, 2) else 0 end,
          'margin_usd', coalesce(fs.sales_usd, 0) - case when v_cny > 0 then round(coalesce(fc.cost_cny, 0) / v_cny, 2) else 0 end,
          'payable_cny', coalesce(st.payable_cny, 0), 'paid_cny', coalesce(st.paid_cny, 0)) as r
        from factories f
        left join fsales fs on fs.factory_id = f.id
        left join fcost fc on fc.factory_id = f.id
        left join fset st on st.factory_id = f.id
        where fs.factory_id is not null or fc.factory_id is not null or st.factory_id is not null) x), '[]'::jsonb),
    'cs', coalesce((select jsonb_agg(r order by r->>'name') from (
        select jsonb_build_object('name', coalesce(a.full_name, '—'), 'role', a.role,
          'conversations', coalesce(cv.conversations, 0),
          'avg_first_reply_min', round(cv.avg_first_reply_min::numeric, 1),
          'reviewed_orders', (select count(*) from orders o where o.cs_reviewed_by = a.id
                                and o.cs_reviewed_at >= v_from and o.cs_reviewed_at < v_to),
          'assisted_orders', (select count(*) from orders o where o.created_by = a.id
                                and o.created_at >= v_from and o.created_at < v_to),
          'won_orders', (select count(*) from orders o
                          where (o.created_by = a.id or o.cs_reviewed_by = a.id)
                            and o.created_at >= v_from and o.created_at < v_to
                            and o.status not in ('pending_payment', 'payment_review', 'cancelled')),
          'quotes', (select count(*) from quotes q where q.created_by = a.id
                       and q.created_at >= v_from and q.created_at < v_to)) as r
        from agents a left join conv cv on cv.assigned_to = a.id) x), '[]'::jsonb)
  ) into v_out;
  return v_out;
end $$;

-- ---------------------------------------------------------------------
-- 4) 出货批次 T14 补全
-- ---------------------------------------------------------------------
-- 贴片入库：仓库收到 GPS 贴片后登记编号（重复编号忽略），返回新登记数量
create or replace function public.fn_wh_register_gps_tags(p_codes text[], p_provider text default null)
returns int
language plpgsql security definer set search_path = public as $$
declare
  v_n int;
  v_provider text := coalesce(nullif(trim(p_provider), ''), 'mock');
begin
  if auth_role() is null or auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;
  if p_codes is null or coalesce(array_length(p_codes, 1), 0) = 0 then raise exception 'invalid_input'; end if;
  if array_length(p_codes, 1) > 500 then raise exception 'invalid_input'; end if;
  insert into gps_tags (tag_code, provider, status)
  select distinct trim(c), v_provider, 'in_stock' from unnest(p_codes) c
  where trim(c) ~ '^[A-Za-z0-9._-]{3,64}$'
  on conflict (tag_code) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- 解绑贴片（13.2：出库前允许解绑重绑，写审计）
create or replace function public.fn_wh_unbind_gps(p_parcel_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_parcel parcels%rowtype;
  v_batch_status text;
begin
  if auth_role() is null or auth_role() <> 'warehouse' then raise exception 'forbidden_role'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'note_required'; end if;
  select * into v_parcel from parcels where id = p_parcel_id for update;
  if not found then raise exception 'parcel_not_found'; end if;
  if v_parcel.gps_tag_id is null then raise exception 'parcel_not_bound'; end if;
  select status into v_batch_status from shipment_batches where id = v_parcel.batch_id for update;
  if v_batch_status not in ('packing', 'gps_attached') then raise exception 'batch_closed'; end if;

  update gps_tags set status = 'in_stock', bound_parcel_id = null, activated_at = null where id = v_parcel.gps_tag_id;
  update parcels set gps_tag_id = null, status = 'packing' where id = p_parcel_id;
  update shipment_batches set status = 'packing' where id = v_parcel.batch_id and status = 'gps_attached';

  insert into audit_logs (actor, actor_role, action, table_name, record_id, before, after)
  values (auth.uid(), 'warehouse', 'gps_unbind', 'parcels', p_parcel_id::text,
          jsonb_build_object('tag_id', v_parcel.gps_tag_id), jsonb_build_object('reason', p_reason));
end $$;

-- 批次资料：柜号、提单号、ETD/ETA（出库前可改；eta 在途中也可更新）
create or replace function public.fn_wh_update_batch(
  p_batch_id uuid, p_container_no text, p_bl_no text, p_etd date, p_eta date
) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_status text;
begin
  if auth_role() is null or auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;
  select status into v_status from shipment_batches where id = p_batch_id for update;
  if not found then raise exception 'batch_not_found'; end if;
  if v_status = 'delivered' then raise exception 'batch_closed'; end if;
  if p_etd is not null and p_eta is not null and p_eta < p_etd then raise exception 'eta_invalid'; end if;
  update shipment_batches
     set container_no = nullif(trim(coalesce(p_container_no, '')), ''),
         bl_no = nullif(trim(coalesce(p_bl_no, '')), ''),
         etd = p_etd, eta = p_eta
   where id = p_batch_id;
end $$;

-- 报关单证与装柜照片（11.3、T14）：文件在私有桶 customs-docs，路径由上传接口生成
create or replace function public.fn_wh_add_customs_doc(
  p_batch_id uuid, p_doc_type text, p_doc_no text, p_file_path text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if auth_role() is null or auth_role() not in ('warehouse', 'admin') then raise exception 'forbidden_role'; end if;
  if p_doc_type not in ('invoice', 'packing_list', 'bl', 'export_decl', 'coo', 'container_photo', 'other') then
    raise exception 'doc_type_invalid';
  end if;
  if coalesce(p_file_path, '') = '' or split_part(p_file_path, '/', 1) <> auth.uid()::text then
    raise exception 'file_invalid';
  end if;
  if not exists (select 1 from shipment_batches where id = p_batch_id) then raise exception 'batch_not_found'; end if;
  insert into customs_docs (batch_id, doc_type, doc_no, file_url, uploaded_by)
  values (p_batch_id, p_doc_type, nullif(trim(coalesce(p_doc_no, '')), ''), p_file_path, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- 批次详情需要每个包裹对应的平台订单号与匿名代号（不含客户资料与金额）
create or replace view v_warehouse_parcels as
  select p.id, p.batch_id, p.label_no, p.status, p.cartons, p.weight_kg, p.volume_cbm,
         o.order_no, o.recipient_code, t.tag_code
  from parcels p
  join orders o on o.id = p.order_id
  left join gps_tags t on t.id = p.gps_tag_id
  where auth_role() in ('warehouse', 'admin');
revoke all on v_warehouse_parcels from public, anon;
grant select on v_warehouse_parcels to authenticated;

-- ---------------------------------------------------------------------
-- 5) 工厂发货照片（T12、11.2）
-- ---------------------------------------------------------------------
alter table sub_orders add column if not exists shipping_photos text[] not null default '{}';

create or replace function public.fn_factory_add_shipping_photos(p_sub_order_id uuid, p_paths text[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_path text;
begin
  if auth_role() is null or auth_role() <> 'factory' then raise exception 'forbidden_role'; end if;
  if p_paths is null or coalesce(array_length(p_paths, 1), 0) = 0 or array_length(p_paths, 1) > 10 then
    raise exception 'photos_required';
  end if;
  foreach v_path in array p_paths loop
    if split_part(v_path, '/', 1) <> auth.uid()::text then raise exception 'file_invalid'; end if;
  end loop;
  update sub_orders set shipping_photos = (shipping_photos || p_paths)[1:20]
   where id = p_sub_order_id and factory_id = auth_factory_id()
     and status in ('in_production', 'shipped_to_warehouse');
  if not found then raise exception 'sub_order_state_invalid'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 6) T17：报价单与代客下单
-- ---------------------------------------------------------------------
alter table quotes add column if not exists note text;
alter table quotes add column if not exists country_code text references countries(code);
update quotes set status = 'sent' where status = 'draft';
alter table quotes drop constraint if exists quotes_status_check;
alter table quotes add constraint quotes_status_check
  check (status in ('draft', 'sent', 'accepted', 'expired', 'cancelled'));
create sequence if not exists quote_no_seq;

-- 客服查找客户（12.5）：只返回本人负责国家的客户；主管、管理员看全部。邮箱来自 auth.users。
create or replace function public.fn_cs_find_customers(p_query text)
returns table (id uuid, email text, full_name text, company text, phone text, country_code text, locale text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_role user_role := auth_role();
  v_q text := '%' || replace(replace(trim(coalesce(p_query, '')), '%', ''), '_', '') || '%';
begin
  if v_role is null or v_role not in ('cs', 'cs_lead', 'admin') then raise exception 'forbidden_role'; end if;
  if length(trim(coalesce(p_query, ''))) < 2 then return; end if;
  return query
    select pf.id, u.email::text, pf.full_name, pf.company, pf.phone, pf.country_code, pf.locale
    from profiles pf join auth.users u on u.id = pf.id
    where pf.role = 'customer' and pf.is_active
      and (v_role in ('cs_lead', 'admin') or pf.country_code = any (fn_auth_agent_countries()))
      and (u.email ilike v_q or pf.full_name ilike v_q or pf.company ilike v_q or pf.phone ilike v_q)
    order by pf.created_at desc
    limit 20;
end $$;

-- 生成报价（12.6）：单价取自数据库售价，客服不能改价；起订量校验同下单；有效期 1–60 天
create or replace function public.fn_cs_create_quote(
  p_customer_id uuid,
  p_country text,
  p_items jsonb,
  p_valid_days int default 14,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  v_lead uuid;
  v_quote uuid;
  v_no text;
  v_item jsonb;
  v_sku uuid;
  v_qty numeric;
  v_price numeric;
  v_moq numeric;
  v_ok boolean;
  v_total numeric := 0;
  v_token text;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if v_role is null or v_role not in ('cs', 'cs_lead') then raise exception 'forbidden_role'; end if;
  if not exists (select 1 from countries where code = p_country and enabled) then raise exception 'country_not_open'; end if;
  if v_role = 'cs' and not (p_country = any (fn_auth_agent_countries())) then raise exception 'country_not_allowed'; end if;
  if p_customer_id is not null and not exists (select 1 from profiles where id = p_customer_id and role = 'customer') then
    raise exception 'customer_not_found';
  end if;
  if p_valid_days is null or p_valid_days < 1 or p_valid_days > 60 then raise exception 'invalid_input'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then raise exception 'cart_empty'; end if;

  insert into leads (customer_id, country_code, source_channel, assigned_to, status)
  values (p_customer_id, p_country, 'cs_quote', v_uid, 'quoted')
  returning id into v_lead;

  v_no := 'QT' || to_char(now() at time zone 'UTC', 'YYMMDD') || '-' || lpad(nextval('quote_no_seq')::text, 4, '0');
  insert into quotes (quote_no, customer_id, lead_id, created_by, valid_until, status, note, country_code)
  values (v_no, p_customer_id, v_lead, v_uid, current_date + p_valid_days, 'sent',
          nullif(trim(coalesce(p_note, '')), ''), p_country)
  returning id, share_token into v_quote, v_token;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sku := (v_item->>'sku_id')::uuid;
    v_qty := (v_item->>'qty')::numeric;
    if v_qty is null or v_qty <= 0 then raise exception 'qty_invalid'; end if;
    select pr.sell_price_usd, s.moq, (s.is_active and p.status = 'published')
      into v_price, v_moq, v_ok
    from skus s join products p on p.id = s.product_id left join sku_prices pr on pr.sku_id = s.id
    where s.id = v_sku;
    if not found then raise exception 'sku_not_found'; end if;
    if not v_ok then raise exception 'sku_not_available'; end if;
    if v_price is null then raise exception 'sku_price_missing'; end if;
    if v_qty < v_moq then raise exception 'moq_not_met'; end if;
    insert into quote_items (quote_id, sku_id, qty, unit_price_usd, line_total_usd)
    values (v_quote, v_sku, v_qty, v_price, round(v_qty * v_price, 2));
    v_total := v_total + round(v_qty * v_price, 2);
  end loop;

  update quotes set total_usd = v_total where id = v_quote;
  return jsonb_build_object('id', v_quote, 'quote_no', v_no, 'share_token', v_token, 'total_usd', v_total);
end $$;

create or replace function public.fn_cs_cancel_quote(p_quote_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth_role() is null or auth_role() not in ('cs', 'cs_lead') then raise exception 'forbidden_role'; end if;
  update quotes set status = 'cancelled'
   where id = p_quote_id and status = 'sent'
     and (created_by = auth.uid() or auth_role() = 'cs_lead');
  if not found then raise exception 'quote_not_found'; end if;
  update leads set status = 'lost' where id = (select lead_id from quotes where id = p_quote_id) and status = 'quoted';
end $$;

-- 客户在线查看报价（凭链接中的随机令牌，无需登录）：只输出报价单与公开商品信息，不含成本
create or replace function public.fn_quote_by_token(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  q quotes%rowtype;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{48}$' then return null; end if;
  select * into q from quotes where share_token = p_token;
  if not found then return null; end if;
  return jsonb_build_object(
    'quote_no', q.quote_no,
    'status', case when q.status = 'sent' and q.valid_until < current_date then 'expired' else q.status end,
    'valid_until', q.valid_until,
    'total_usd', q.total_usd,
    'country_code', q.country_code,
    'note', q.note,
    'created_at', q.created_at,
    'items', coalesce((select jsonb_agg(jsonb_build_object(
        'sku_id', i.sku_id, 'sku_code', s.sku_code, 'product_name', p.name, 'color', s.color,
        'unit', s.unit, 'image', s.images[1], 'qty', i.qty,
        'unit_price_usd', i.unit_price_usd, 'line_total_usd', i.line_total_usd) order by s.sku_code)
      from quote_items i join skus s on s.id = i.sku_id join products p on p.id = s.product_id
      where i.quote_id = q.id), '[]'::jsonb));
end $$;
grant execute on function fn_quote_by_token(text) to anon, authenticated;

-- 客户按报价下单后关联报价与询盘（订单仍由 fn_create_order 生成，金额以数据库为准）
create or replace function public.fn_quote_accept(p_token text, p_order_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  q quotes%rowtype;
begin
  if auth_role() is null or auth_role() <> 'customer' then raise exception 'forbidden_role'; end if;
  select * into q from quotes where share_token = p_token for update;
  if not found then raise exception 'quote_not_found'; end if;
  if q.status <> 'sent' or q.valid_until < current_date then raise exception 'quote_not_open'; end if;
  if q.customer_id is not null and q.customer_id <> auth.uid() then raise exception 'quote_not_found'; end if;
  if not exists (select 1 from orders where id = p_order_id and customer_id = auth.uid() and quote_id is null) then
    raise exception 'order_not_found';
  end if;
  update orders set quote_id = q.id where id = p_order_id;
  update quotes set status = 'accepted', customer_id = auth.uid() where id = q.id;
  update leads set status = 'pending_payment', customer_id = coalesce(customer_id, auth.uid()) where id = q.lead_id;
end $$;

-- ---------------------------------------------------------------------
-- 执行授权：新函数默认只给登录用户；内部判断角色
-- ---------------------------------------------------------------------
revoke execute on function fn_submit_album(uuid, text, jsonb, text, text, text[], text) from public, anon;
revoke execute on function fn_admin_review_album(uuid, text, text) from public, anon;
revoke execute on function fn_factory_delete_album(uuid) from public, anon;
revoke execute on function fn_fin_mark_settlements_paid(uuid[], date, text, text, numeric) from public, anon;
revoke execute on function fn_fin_report(date, date) from public, anon;
revoke execute on function fn_wh_register_gps_tags(text[], text) from public, anon;
revoke execute on function fn_wh_unbind_gps(uuid, text) from public, anon;
revoke execute on function fn_wh_update_batch(uuid, text, text, date, date) from public, anon;
revoke execute on function fn_wh_add_customs_doc(uuid, text, text, text) from public, anon;
revoke execute on function fn_factory_add_shipping_photos(uuid, text[]) from public, anon;
revoke execute on function fn_cs_find_customers(text) from public, anon;
revoke execute on function fn_cs_create_quote(uuid, text, jsonb, int, text) from public, anon;
revoke execute on function fn_cs_cancel_quote(uuid) from public, anon;
revoke execute on function fn_quote_accept(text, uuid) from public, anon;
grant execute on function fn_submit_album(uuid, text, jsonb, text, text, text[], text) to authenticated;
grant execute on function fn_admin_review_album(uuid, text, text) to authenticated;
grant execute on function fn_factory_delete_album(uuid) to authenticated;
grant execute on function fn_fin_mark_settlements_paid(uuid[], date, text, text, numeric) to authenticated;
grant execute on function fn_fin_report(date, date) to authenticated;
grant execute on function fn_wh_register_gps_tags(text[], text) to authenticated;
grant execute on function fn_wh_unbind_gps(uuid, text) to authenticated;
grant execute on function fn_wh_update_batch(uuid, text, text, date, date) to authenticated;
grant execute on function fn_wh_add_customs_doc(uuid, text, text, text) to authenticated;
grant execute on function fn_factory_add_shipping_photos(uuid, text[]) to authenticated;
grant execute on function fn_cs_find_customers(text) to authenticated;
grant execute on function fn_cs_create_quote(uuid, text, jsonb, int, text) to authenticated;
grant execute on function fn_cs_cancel_quote(uuid) to authenticated;
grant execute on function fn_quote_accept(text, uuid) to authenticated;
