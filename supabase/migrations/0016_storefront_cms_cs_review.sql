-- =====================================================================
-- 0016_storefront_cms_cs_review.sql  网站内容后台 + 客服审核订单 + XTransfer 收款预留
--
-- 负责人 2026-12-02 新需求（偏离手册 V1.1 之处已在 docs/STATUS.md 记录）：
--   1. 网站内容可在后台编辑：平台介绍、厂家介绍、展会、展厅、海外办公室、轮播图、
--      合作酒店 logo 墙、图册、客服说明。新增 site_pages 与 cms_items 两张表，
--      公开只读启用中的内容，只有 admin 可写，写操作进审计。
--   2. 新的下单流程：客户下单 → 客服审核订单 → 系统把收款账户/收款码（XTransfer）
--      与订单一并生成 → 客户付款并上传凭证 → 财务核实 → 后续履约不变。
--      orders 新增 cs_review 等列；新增 fn_cs_review_order；首付款单在客服审核通过前
--      不能提交凭证（触发器保证）；超时取消从客服审核通过时开始计时。
--   3. 客服需要在审核阶段看到新订单：fn_order_visible 放宽为“客服看本人负责国家的
--      全部订单，客服主管看全部”。付款单（payments）对客服仍不可见，策略不变。
--   4. 新建公开存储桶 site-media，admin 上传网站图片。
--
-- 回退：drop trigger trg_payments_require_cs_review on payments;
--       drop function fn_payments_require_cs_review, fn_cs_review_order, fn_payment_account_usable;
--       恢复 0006 的 fn_order_visible 与 0008 的 fn_expire_unpaid_orders；
--       alter table orders drop column cs_review, cs_reviewed_by, cs_reviewed_at, cs_note, payment_instructions;
--       drop policy products_admin_update, skus_admin_update, sku_costs_admin_write; drop trigger audit_products, audit_skus;
--       drop table cms_items, site_pages; delete from storage.buckets where id = 'site-media'（桶需先清空）。
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1) 内容表
-- ---------------------------------------------------------------------
create table if not exists site_pages (
  slug text primary key check (slug in ('about', 'manufacturers', 'exhibitions', 'showrooms', 'offices', 'service', 'home')),
  title jsonb not null default '{}',     -- {en, zh, vi, id}
  summary jsonb not null default '{}',
  body jsonb not null default '{}',      -- 每种语言一段纯文本，空行分段
  hero_url text,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

create table if not exists cms_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('banner', 'office', 'partner', 'exhibition', 'showroom', 'gallery', 'support')),
  title jsonb not null default '{}',
  subtitle jsonb not null default '{}',
  body jsonb not null default '{}',
  image_url text,
  link_url text,
  meta jsonb not null default '{}',      -- 办公室：country_code/phone/email/hours；展会：date/city/booth 等
  sort int not null default 0,
  is_active boolean not null default true,
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists cms_items_kind_idx on cms_items (kind, sort);

alter table site_pages enable row level security;
alter table cms_items enable row level security;

create policy site_pages_public_read on site_pages for select using (true);
create policy site_pages_admin_write on site_pages for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
create policy cms_items_public_read on cms_items for select using (is_active or auth_role() = 'admin');
create policy cms_items_admin_write on cms_items for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

revoke all on site_pages, cms_items from anon;
grant select on site_pages, cms_items to anon;
grant select, insert, update, delete on site_pages, cms_items to authenticated;

create trigger audit_site_pages after insert or update or delete on site_pages
  for each row execute function fn_audit();
create trigger audit_cms_items after insert or update or delete on cms_items
  for each row execute function fn_audit();

-- 联系渠道（客服）也走审计（0005 未挂）
drop trigger if exists audit_contact_channels on contact_channels;
create trigger audit_contact_channels after insert or update or delete on contact_channels
  for each row execute function fn_audit();

-- 后台修改产品图片、说明、价格：admin 可更新产品与 SKU，可写出厂价（sku_costs 已有重算售价触发器）。
-- 工厂仍只能经 fn_factory_submit_product 提交，权限不变。
create policy products_admin_update on products for update
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
create policy skus_admin_update on skus for update
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
create policy sku_costs_admin_write on sku_costs for all
  using (auth_role() = 'admin') with check (auth_role() = 'admin');
drop trigger if exists audit_products on products;
create trigger audit_products after insert or update or delete on products
  for each row execute function fn_audit();
drop trigger if exists audit_skus on skus;
create trigger audit_skus after insert or update or delete on skus
  for each row execute function fn_audit();

-- ---------------------------------------------------------------------
-- 2) 网站图片桶（公开读，admin 写）
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('site-media', 'site-media', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'])
on conflict (id) do nothing;

create policy site_media_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'site-media' and public.auth_role() = 'admin');
create policy site_media_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'site-media' and public.auth_role() = 'admin');
create policy site_media_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'site-media' and public.auth_role() = 'admin');

-- ---------------------------------------------------------------------
-- 3) 订单：客服审核 + 收款指引
-- ---------------------------------------------------------------------
alter table orders
  add column if not exists cs_review text not null default 'pending'
    check (cs_review in ('pending', 'approved', 'rejected')),
  add column if not exists cs_reviewed_by uuid references profiles(id),
  add column if not exists cs_reviewed_at timestamptz,
  add column if not exists cs_note text,
  add column if not exists payment_instructions jsonb;  -- 审核通过时生成的收款信息（XTransfer 账户/收款码快照）

create index if not exists orders_cs_review_idx on orders (cs_review, created_at desc);

-- 单个收款账户是否可用（与 fn_has_usable_payment_account / accounts.ts 的判定一致）
create or replace function public.fn_payment_account_usable(p_account_id uuid)
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from payment_accounts pa
    where pa.id = p_account_id
      and pa.is_active
      and not (coalesce(pa.account_name, '') ~* 'placeholder|todo|待填|示例|example|changeme|xxx')
      and not (coalesce(pa.account_no, '') ~* 'placeholder|todo|待填|示例|example|changeme|xxx')
      and not (coalesce(pa.qr_image_url, '') ~* 'placeholder|todo|待填|示例|example|changeme|xxx')
      and not exists (
        select 1 from jsonb_each_text(coalesce(pa.details, '{}'::jsonb)) d
        where d.value ~* 'placeholder|todo|待填|示例|example|changeme|xxx'
      )
      and case pa.type
            when 'qr' then coalesce(pa.qr_image_url, '') <> ''
            else coalesce(btrim(pa.account_name), '') <> ''
                 and coalesce(btrim(pa.account_no), '') <> ''
                 and not (regexp_replace(coalesce(pa.account_no, ''), '[\s-]', '', 'g') ~ '^0+$')
          end
  )
$$;
revoke all on function fn_payment_account_usable(uuid) from public, anon, authenticated;

-- 客服审核订单。
--   approve：必须选一个属于订单国家、启用且可用的收款账户；p_extra 是服务端 XTransfer
--            适配层返回的附加信息（收款链接、外部单号等），只做展示，不参与金额计算。
--            金额与付款备注码一律取自 payments 表，不接受前端传入。
--            允许在客户提交首付凭证之前重新生成（换账户）。
--   reject ：必须填原因；订单取消，cancel_reason = cs_rejected。
create or replace function public.fn_cs_review_order(
  p_order_id uuid,
  p_decision text,
  p_account_id uuid default null,
  p_extra jsonb default null,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_role user_role := auth_role();
  o orders%rowtype;
  v_acc payment_accounts%rowtype;
  v_instr jsonb;
begin
  if v_uid is null then raise exception 'unauthenticated'; end if;
  if v_role is null or v_role not in ('cs', 'cs_lead', 'admin') then raise exception 'forbidden_role'; end if;
  if p_decision not in ('approve', 'reject') then raise exception 'decision_invalid'; end if;

  select * into o from orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if v_role = 'cs' and not (o.country_code = any (fn_auth_agent_countries())) then
    raise exception 'order_not_found';
  end if;

  if o.status <> 'pending_payment' or o.payment_state <> 'unpaid' then raise exception 'order_state_invalid'; end if;
  if o.cs_review = 'rejected' then raise exception 'order_state_invalid'; end if;
  if exists (select 1 from payments p where p.order_id = o.id and p.kind in ('full', 'deposit')
             and p.status <> 'pending') then
    raise exception 'order_state_invalid';
  end if;

  if p_decision = 'reject' then
    if coalesce(btrim(p_note), '') = '' then raise exception 'note_required'; end if;
    update orders set cs_review = 'rejected', cs_reviewed_by = v_uid, cs_reviewed_at = now(),
                      cs_note = p_note, status = 'cancelled', cancel_reason = 'cs_rejected'
      where id = o.id;
    return jsonb_build_object('order_id', o.id, 'cs_review', 'rejected');
  end if;

  if p_account_id is null then raise exception 'account_required'; end if;
  select * into v_acc from payment_accounts where id = p_account_id;
  if not found or v_acc.country_code <> o.country_code or not fn_payment_account_usable(p_account_id) then
    raise exception 'account_invalid';
  end if;

  v_instr := jsonb_build_object(
    'provider', coalesce(v_acc.details->>'provider', 'bank'),
    'order_no', o.order_no,
    'account', jsonb_build_object(
      'id', v_acc.id, 'type', v_acc.type, 'label', v_acc.label,
      'account_name', v_acc.account_name, 'account_no', v_acc.account_no,
      'qr_image_url', v_acc.qr_image_url, 'currency', v_acc.currency, 'details', v_acc.details),
    'payments', (select coalesce(jsonb_agg(jsonb_build_object(
                    'kind', p.kind, 'reference_code', p.reference_code,
                    'amount_local', p.amount_local, 'amount_usd', p.amount_usd, 'currency', p.currency)
                    order by p.created_at), '[]'::jsonb)
                 from payments p where p.order_id = o.id),
    'extra', coalesce(p_extra, '{}'::jsonb),
    'generated_at', now(),
    'generated_by', v_uid
  );

  update orders set cs_review = 'approved', cs_reviewed_by = v_uid, cs_reviewed_at = now(),
                    cs_note = nullif(btrim(coalesce(p_note, '')), ''), payment_instructions = v_instr
    where id = o.id;
  return jsonb_build_object('order_id', o.id, 'cs_review', 'approved');
end $$;
revoke all on function fn_cs_review_order(uuid, text, uuid, jsonb, text) from public, anon;
grant execute on function fn_cs_review_order(uuid, text, uuid, jsonb, text) to authenticated;

-- 首付款单在客服审核通过前不能提交凭证（不改动 fn_submit_payment 本体）
create or replace function public.fn_payments_require_cs_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted'
     and new.kind in ('full', 'deposit') then
    if not exists (select 1 from orders o where o.id = new.order_id and o.cs_review = 'approved') then
      raise exception 'order_not_reviewed';
    end if;
  end if;
  return new;
end $$;
revoke all on function fn_payments_require_cs_review() from public, anon, authenticated;

drop trigger if exists trg_payments_require_cs_review on payments;
create trigger trg_payments_require_cs_review before update on payments
  for each row execute function fn_payments_require_cs_review();

-- 订单可见性：客服审核需要在付款前看到订单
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
  if r = 'cs_lead' then return true; end if;
  if r = 'cs' then return o.country_code = any (fn_auth_agent_countries()); end if;
  return false;
end $$;

-- 超时取消：从客服审核通过（收款信息生成）时开始计时；待审核订单不会被超时取消
create or replace function public.fn_expire_unpaid_orders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_hours numeric := fn_setting_numeric('payment_expire_hours');
  v_count int := 0;
  o_id uuid;
begin
  for o_id in
    select o.id
    from orders o
    where o.status = 'pending_payment'
      and o.payment_state = 'unpaid'
      and o.cs_review = 'approved'
      and o.cs_reviewed_at < now() - make_interval(hours => v_hours::int)
      and exists (
        select 1 from payments p
        where p.order_id = o.id and p.kind in ('full', 'deposit') and p.status = 'pending'
      )
  loop
    update orders set status = 'cancelled', cancel_reason = 'payment_timeout' where id = o_id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- 包装标签：仓库按订单号打印（只含订单号、匿名代号、目的国、SKU 与数量，不含客户资料与价格）
-- 复用 v_warehouse_pick，无需新视图。

-- ---------------------------------------------------------------------
-- 4) 默认内容（占位，可在后台修改）
-- ---------------------------------------------------------------------
insert into site_pages (slug, title, summary, body) values
('about',
 '{"zh":"平台介绍","en":"About Veluno","vi":"Giới thiệu Veluno","id":"Tentang Veluno"}',
 '{"zh":"连接中国优质面料工厂与东南亚酒店、地产及设计项目的一站式选材平台。","en":"A one-stop sourcing platform connecting premium Chinese fabric mills with hotel, property and design projects across Southeast Asia.","vi":"Nền tảng chọn vải trọn gói kết nối xưởng vải cao cấp Trung Quốc với các dự án khách sạn, bất động sản và thiết kế tại Đông Nam Á.","id":"Platform pengadaan terpadu yang menghubungkan pabrik kain premium Tiongkok dengan proyek hotel, properti, dan desain di Asia Tenggara."}',
 '{"zh":"Veluno 是唯一销售方：客户只与平台交易，平台统一负责选材、报价、收款、质检、拼柜、出口与清关。\n\n我们专注高端窗帘面料与酒店工程遮光面料，覆盖遮光布、纱帘、丝绒、提花、阻燃面料等品类，每一款面料都经过平台验厂与到仓质检。\n\n从样品、下单到送达，同一个订单号贯穿全程，客户随时可以查看付款、生产与物流进度。","en":"Veluno is the sole seller of record: customers trade only with the platform, which handles sourcing, quotation, payment collection, QC, consolidation, export and customs.\n\nWe focus on premium curtain fabrics and hotel-project blackout textiles, including blackout, sheers, velvet, jacquard and flame-retardant fabrics. Every mill is audited and every shipment is inspected at our warehouse.\n\nFrom sample to delivery, one order number follows your goods all the way, so you can track payment, production and shipping at any time.","vi":"Veluno là bên bán duy nhất: khách hàng chỉ giao dịch với nền tảng; nền tảng phụ trách chọn vải, báo giá, thu tiền, kiểm hàng, gom hàng, xuất khẩu và thông quan.\n\nChúng tôi chuyên vải rèm cao cấp và vải cản sáng cho dự án khách sạn.\n\nTừ mẫu đến giao hàng, một mã đơn hàng duy nhất theo suốt hành trình.","id":"Veluno adalah satu-satunya penjual: pelanggan hanya bertransaksi dengan platform, yang menangani pemilihan bahan, penawaran, pembayaran, QC, konsolidasi, ekspor, dan bea cukai.\n\nKami fokus pada kain gorden premium dan kain blackout untuk proyek hotel.\n\nDari sampel hingga pengiriman, satu nomor pesanan menyertai barang Anda sepanjang perjalanan."}'),
('manufacturers',
 '{"zh":"厂家介绍","en":"Our Mills","vi":"Nhà máy đối tác","id":"Pabrik Mitra"}',
 '{"zh":"平台合作的面料工厂均经过实地验厂，具备酒店工程供货经验。","en":"Every partner mill is audited on site and experienced in hotel-project supply.","vi":"Mỗi nhà máy đối tác đều được kiểm định tại chỗ và có kinh nghiệm cung ứng dự án khách sạn.","id":"Setiap pabrik mitra diaudit langsung dan berpengalaman memasok proyek hotel."}',
 '{"zh":"我们的工厂主要分布在浙江绍兴、海宁、桐乡等中国窗帘面料产业带，产品涵盖三层遮光、涂层遮光、阻燃面料、高精密提花与天然麻感纱帘。\n\n为保护交易安全，前台只展示工厂编号、简介、产能、认证与图册，不展示工厂联系方式；所有询价与订单由平台统一受理。","en":"Our mills are located in China''s curtain-fabric clusters such as Shaoxing, Haining and Tongxiang in Zhejiang, producing triple-weave blackout, coated blackout, flame-retardant fabrics, fine jacquards and natural linen-look sheers.\n\nTo keep every transaction safe, the storefront shows each mill''s code, profile, capacity, certifications and catalog only. All enquiries and orders are handled by the platform.","vi":"Các nhà máy tập trung tại các cụm ngành vải rèm Thiệu Hưng, Hải Ninh, Đồng Hương (Chiết Giang).\n\nTrang web chỉ hiển thị mã nhà máy, giới thiệu, năng lực, chứng nhận và catalogue; mọi yêu cầu do nền tảng tiếp nhận.","id":"Pabrik kami berada di sentra kain gorden Shaoxing, Haining, dan Tongxiang (Zhejiang).\n\nSitus hanya menampilkan kode pabrik, profil, kapasitas, sertifikasi, dan katalog; semua permintaan ditangani platform."}'),
('exhibitions',
 '{"zh":"展会信息","en":"Exhibitions","vi":"Triển lãm","id":"Pameran"}',
 '{"zh":"我们代表合作工厂参加东南亚及中国的家纺与酒店用品展会，欢迎到展位看样。","en":"We exhibit on behalf of our mills at home-textile and hospitality fairs across Southeast Asia and China. Visit our booth to see samples.","vi":"Chúng tôi tham gia các hội chợ dệt may gia dụng và khách sạn tại Đông Nam Á và Trung Quốc.","id":"Kami berpameran di pameran tekstil rumah dan perhotelan di Asia Tenggara dan Tiongkok."}',
 '{}'),
('showrooms',
 '{"zh":"展厅信息","en":"Showrooms","vi":"Showroom","id":"Showroom"}',
 '{"zh":"在展厅可以触摸实物面料、查看遮光效果，并与客服当面确认方案。","en":"Touch the real fabrics, test blackout performance and finalise your specification with our team in person.","vi":"Chạm vào vải thật, thử độ cản sáng và chốt phương án trực tiếp với đội ngũ của chúng tôi.","id":"Sentuh kain asli, uji performa blackout, dan finalkan spesifikasi bersama tim kami."}',
 '{}'),
('offices',
 '{"zh":"海外办公室","en":"Regional Offices","vi":"Văn phòng khu vực","id":"Kantor Regional"}',
 '{"zh":"越南、马来西亚、印度尼西亚、泰国连锁办公室，就近为您服务。","en":"Our offices in Vietnam, Malaysia, Indonesia and Thailand serve you locally.","vi":"Văn phòng tại Việt Nam, Malaysia, Indonesia và Thái Lan phục vụ bạn tại chỗ.","id":"Kantor kami di Vietnam, Malaysia, Indonesia, dan Thailand melayani Anda secara lokal."}',
 '{}'),
('service',
 '{"zh":"客服与付款说明","en":"Service & Payment","vi":"Dịch vụ & Thanh toán","id":"Layanan & Pembayaran"}',
 '{"zh":"下单后客服会在工作时间内审核订单，审核通过后系统生成该订单专属的收款信息。","en":"After you place an order, our team reviews it during business hours; once approved, the system issues payment details for that order.","vi":"Sau khi đặt hàng, đội ngũ sẽ duyệt đơn trong giờ làm việc; khi duyệt xong, hệ thống tạo thông tin thanh toán riêng cho đơn.","id":"Setelah Anda memesan, tim kami meninjau pesanan pada jam kerja; setelah disetujui, sistem menerbitkan detail pembayaran untuk pesanan tersebut."}',
 '{"zh":"1. 选好面料加入购物车并提交订单，系统生成订单号。\n2. 客服审核订单（规格、数量、交期、运输），通过后生成收款账户或收款码，付款请在备注中填写付款备注码。\n3. 付款后上传凭证，财务核实到账后订单生效，进入生产。\n4. 工厂生产、仓库质检打包，外箱标签印有同一订单号，直到送达。","en":"1. Add fabrics to your cart and submit the order; the system assigns an order number.\n2. Our team reviews the order (spec, quantity, lead time, shipping). Once approved, collection account or QR code is issued. Please put the payment reference in your transfer note.\n3. Upload your payment proof. After finance verifies receipt, the order goes into production.\n4. Mills produce, our warehouse inspects and packs. The carton label carries the same order number until delivery.","vi":"1. Thêm vải vào giỏ và gửi đơn; hệ thống cấp mã đơn.\n2. Đội ngũ duyệt đơn, sau đó cấp tài khoản hoặc mã QR thanh toán.\n3. Tải lên chứng từ thanh toán; sau khi tài chính xác nhận, đơn đi vào sản xuất.\n4. Nhãn thùng hàng in cùng mã đơn cho đến khi giao.","id":"1. Tambahkan kain ke keranjang dan kirim pesanan; sistem memberi nomor pesanan.\n2. Tim meninjau pesanan, lalu menerbitkan rekening atau kode QR pembayaran.\n3. Unggah bukti bayar; setelah keuangan memverifikasi, pesanan diproduksi.\n4. Label karton memuat nomor pesanan yang sama hingga diterima."}')
on conflict (slug) do nothing;

insert into cms_items (kind, sort, title, subtitle, link_url, meta) values
('banner', 10,
 '{"zh":"酒店工程遮光面料","en":"Hotel-grade blackout fabrics","vi":"Vải cản sáng tiêu chuẩn khách sạn","id":"Kain blackout standar hotel"}',
 '{"zh":"三层遮光 · 阻燃认证 · 大货稳定交付","en":"Triple-weave blackout · FR certified · Consistent bulk supply","vi":"Cản sáng 3 lớp · Chống cháy · Giao hàng ổn định","id":"Blackout tiga lapis · Tahan api · Pasokan stabil"}',
 '/factories', '{"tone":"charcoal"}'),
('banner', 20,
 '{"zh":"高端窗帘面料","en":"Premium curtain fabrics","vi":"Vải rèm cao cấp","id":"Kain gorden premium"}',
 '{"zh":"丝绒、提花、麻感纱帘，源自中国核心产业带","en":"Velvet, jacquard and linen-look sheers from China''s leading mills","vi":"Nhung, jacquard và voan giả lanh từ các xưởng hàng đầu","id":"Beludru, jacquard, dan sheer bertekstur linen dari pabrik terbaik"}',
 '/factories', '{"tone":"champagne"}'),
('banner', 30,
 '{"zh":"一个订单号，贯穿到交付","en":"One order number, door to door","vi":"Một mã đơn, từ xưởng đến tận nơi","id":"Satu nomor pesanan, hingga tiba"}',
 '{"zh":"客服审核 · 专属收款 · 质检拼柜 · 全程追踪","en":"Reviewed by our team · Dedicated payment details · QC & consolidation · Full tracking","vi":"Duyệt đơn · Thanh toán riêng · Kiểm hàng · Theo dõi","id":"Ditinjau tim · Pembayaran khusus · QC · Pelacakan"}',
 '/service', '{"tone":"ivory"}');

insert into cms_items (kind, sort, title, body, meta) values
('office', 10, '{"zh":"越南 · 胡志明市办公室","en":"Vietnam · Ho Chi Minh City","vi":"Việt Nam · TP. Hồ Chí Minh","id":"Vietnam · Ho Chi Minh City"}',
 '{"zh":"地址待更新（可在后台修改）","en":"Address to be updated (editable in admin)","vi":"Địa chỉ sẽ được cập nhật","id":"Alamat akan diperbarui"}',
 '{"country_code":"VN","phone":"","email":"","hours":"Mon–Sat 08:30–17:30"}'),
('office', 20, '{"zh":"马来西亚 · 吉隆坡办公室","en":"Malaysia · Kuala Lumpur","vi":"Malaysia · Kuala Lumpur","id":"Malaysia · Kuala Lumpur"}',
 '{"zh":"地址待更新（可在后台修改）","en":"Address to be updated (editable in admin)","vi":"Địa chỉ sẽ được cập nhật","id":"Alamat akan diperbarui"}',
 '{"country_code":"MY","phone":"","email":"","hours":"Mon–Fri 09:00–18:00"}'),
('office', 30, '{"zh":"印度尼西亚 · 雅加达办公室","en":"Indonesia · Jakarta","vi":"Indonesia · Jakarta","id":"Indonesia · Jakarta"}',
 '{"zh":"地址待更新（可在后台修改）","en":"Address to be updated (editable in admin)","vi":"Địa chỉ sẽ được cập nhật","id":"Alamat akan diperbarui"}',
 '{"country_code":"ID","phone":"","email":"","hours":"Mon–Fri 09:00–18:00"}'),
('office', 40, '{"zh":"泰国 · 曼谷办公室","en":"Thailand · Bangkok","vi":"Thái Lan · Bangkok","id":"Thailand · Bangkok"}',
 '{"zh":"地址待更新（可在后台修改）","en":"Address to be updated (editable in admin)","vi":"Địa chỉ sẽ được cập nhật","id":"Alamat akan diperbarui"}',
 '{"country_code":"TH","phone":"","email":"","hours":"Mon–Fri 09:00–18:00"}');

insert into cms_items (kind, sort, title, body, meta) values
('exhibition', 10, '{"zh":"越南国际家纺及酒店用品展（示例）","en":"Vietnam Home Textile & Hospitality Expo (sample)","vi":"Triển lãm Dệt may gia dụng & Khách sạn Việt Nam (mẫu)","id":"Pameran Tekstil Rumah & Perhotelan Vietnam (contoh)"}',
 '{"zh":"展期、展馆与展位号待更新","en":"Dates, hall and booth to be announced","vi":"Ngày, sảnh và gian hàng sẽ cập nhật","id":"Tanggal, hall, dan booth akan diumumkan"}',
 '{"city":"Ho Chi Minh City","date":"TBA","booth":"TBA"}'),
('exhibition', 20, '{"zh":"雅加达建材与酒店工程展（示例）","en":"Jakarta Building & Hospitality Fair (sample)","vi":"Hội chợ Xây dựng & Khách sạn Jakarta (mẫu)","id":"Pameran Bangunan & Perhotelan Jakarta (contoh)"}',
 '{"zh":"展期、展馆与展位号待更新","en":"Dates, hall and booth to be announced","vi":"Ngày, sảnh và gian hàng sẽ cập nhật","id":"Tanggal, hall, dan booth akan diumumkan"}',
 '{"city":"Jakarta","date":"TBA","booth":"TBA"}'),
('exhibition', 30, '{"zh":"中国（上海）国际家纺展（示例）","en":"Intertextile Shanghai Home Textiles (sample)","vi":"Hội chợ Dệt may gia dụng Thượng Hải (mẫu)","id":"Pameran Tekstil Rumah Shanghai (contoh)"}',
 '{"zh":"展期、展馆与展位号待更新","en":"Dates, hall and booth to be announced","vi":"Ngày, sảnh và gian hàng sẽ cập nhật","id":"Tanggal, hall, dan booth akan diumumkan"}',
 '{"city":"Shanghai","date":"TBA","booth":"TBA"}');

insert into cms_items (kind, sort, title, body, meta) values
('showroom', 10, '{"zh":"胡志明市样品展厅","en":"Ho Chi Minh City Showroom","vi":"Showroom TP. Hồ Chí Minh","id":"Showroom Ho Chi Minh City"}',
 '{"zh":"地址与开放时间待更新，参观请提前联系客服预约。","en":"Address and opening hours to be updated. Please book a visit with our team.","vi":"Địa chỉ và giờ mở cửa sẽ cập nhật. Vui lòng đặt lịch trước.","id":"Alamat dan jam buka akan diperbarui. Silakan buat janji."}',
 '{"country_code":"VN"}'),
('showroom', 20, '{"zh":"雅加达样品展厅","en":"Jakarta Showroom","vi":"Showroom Jakarta","id":"Showroom Jakarta"}',
 '{"zh":"地址与开放时间待更新，参观请提前联系客服预约。","en":"Address and opening hours to be updated. Please book a visit with our team.","vi":"Địa chỉ và giờ mở cửa sẽ cập nhật. Vui lòng đặt lịch trước.","id":"Alamat dan jam buka akan diperbarui. Silakan buat janji."}',
 '{"country_code":"ID"}');

-- 合作酒店 logo 墙：只放中性占位文字，真实品牌 logo 须获授权后由管理员上传
insert into cms_items (kind, sort, title, meta)
select 'partner', g * 10,
       jsonb_build_object('zh', '合作酒店 ' || g, 'en', 'Hotel Partner ' || g, 'vi', 'Khách sạn đối tác ' || g, 'id', 'Mitra Hotel ' || g),
       '{"placeholder":true}'::jsonb
from generate_series(1, 8) g;
