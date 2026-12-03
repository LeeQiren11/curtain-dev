import type { CmsItem, SitePage, SiteSlug } from "./types";

/**
 * 占位内容：与 0016 迁移写入数据库的默认内容一致，仅在数据库不可用时兜底显示。
 * 正式内容请在后台“网站内容”里修改，不要改这里。
 */

const page = (slug: SiteSlug, title: SitePage["title"], summary: SitePage["summary"], body: SitePage["body"] = {}): SitePage => ({
  slug, title, summary, body, hero_url: null,
});

export const DEFAULT_PAGES: Record<SiteSlug, SitePage> = {
  about: page("about",
    { zh: "平台介绍", en: "About Veluno", vi: "Giới thiệu Veluno", id: "Tentang Veluno" },
    {
      zh: "连接中国优质面料工厂与东南亚酒店、地产及设计项目的一站式选材平台。",
      en: "A one-stop sourcing platform connecting premium Chinese fabric mills with hotel, property and design projects across Southeast Asia.",
    },
    {
      zh: "Veluno 是唯一销售方：客户只与平台交易，平台统一负责选材、报价、收款、质检、拼柜、出口与清关。\n\n我们专注高端窗帘面料与酒店工程遮光面料，每一款面料都经过平台验厂与到仓质检。\n\n从样品、下单到送达，同一个订单号贯穿全程。",
      en: "Veluno is the sole seller of record: customers trade only with the platform, which handles sourcing, quotation, payment collection, QC, consolidation, export and customs.\n\nWe focus on premium curtain fabrics and hotel-project blackout textiles. Every mill is audited and every shipment is inspected.\n\nFrom sample to delivery, one order number follows your goods all the way.",
    }),
  manufacturers: page("manufacturers",
    { zh: "厂家介绍", en: "Our Mills", vi: "Nhà máy đối tác", id: "Pabrik Mitra" },
    { zh: "平台合作的面料工厂均经过实地验厂，具备酒店工程供货经验。", en: "Every partner mill is audited on site and experienced in hotel-project supply." }),
  exhibitions: page("exhibitions",
    { zh: "展会信息", en: "Exhibitions", vi: "Triển lãm", id: "Pameran" },
    { zh: "我们代表合作工厂参加东南亚及中国的家纺与酒店用品展会，欢迎到展位看样。", en: "We exhibit on behalf of our mills at home-textile and hospitality fairs. Visit our booth to see samples." }),
  showrooms: page("showrooms",
    { zh: "展厅信息", en: "Showrooms", vi: "Showroom", id: "Showroom" },
    { zh: "在展厅可以触摸实物面料、查看遮光效果，并与客服当面确认方案。", en: "Touch the real fabrics, test blackout performance and finalise your specification in person." }),
  offices: page("offices",
    { zh: "海外办公室", en: "Regional Offices", vi: "Văn phòng khu vực", id: "Kantor Regional" },
    { zh: "越南、马来西亚、印度尼西亚、泰国连锁办公室，就近为您服务。", en: "Our offices in Vietnam, Malaysia, Indonesia and Thailand serve you locally." }),
  service: page("service",
    { zh: "客服与付款说明", en: "Service & Payment", vi: "Dịch vụ & Thanh toán", id: "Layanan & Pembayaran" },
    { zh: "下单后客服会审核订单，审核通过后系统生成该订单专属的收款信息。", en: "After you order, our team reviews it; once approved, the system issues payment details for that order." }),
};

let n = 0;
const item = (kind: CmsItem["kind"], title: CmsItem["title"], extra: Partial<CmsItem> = {}): CmsItem => ({
  id: `default-${kind}-${++n}`,
  kind,
  title,
  subtitle: {},
  body: {},
  image_url: null,
  link_url: null,
  meta: {},
  sort: n,
  is_active: true,
  ...extra,
});

const ADDR = { zh: "地址待更新（可在后台修改）", en: "Address to be updated (editable in admin)" };

export const DEFAULT_ITEMS: CmsItem[] = [
  item("banner", { zh: "酒店工程遮光面料", en: "Hotel-grade blackout fabrics" }, {
    subtitle: { zh: "三层遮光 · 阻燃认证 · 大货稳定交付", en: "Triple-weave blackout · FR certified · Consistent bulk supply" },
    link_url: "/factories", meta: { tone: "charcoal" },
  }),
  item("banner", { zh: "高端窗帘面料", en: "Premium curtain fabrics" }, {
    subtitle: { zh: "丝绒、提花、麻感纱帘，源自中国核心产业带", en: "Velvet, jacquard and linen-look sheers from China's leading mills" },
    link_url: "/factories", meta: { tone: "champagne" },
  }),
  item("banner", { zh: "一个订单号，贯穿到交付", en: "One order number, door to door" }, {
    subtitle: { zh: "客服审核 · 专属收款 · 质检拼柜 · 全程追踪", en: "Reviewed by our team · Dedicated payment details · QC · Full tracking" },
    link_url: "/service", meta: { tone: "ivory" },
  }),
  item("office", { zh: "越南 · 胡志明市办公室", en: "Vietnam · Ho Chi Minh City" }, { body: ADDR, meta: { country_code: "VN", hours: "Mon–Sat 08:30–17:30" } }),
  item("office", { zh: "马来西亚 · 吉隆坡办公室", en: "Malaysia · Kuala Lumpur" }, { body: ADDR, meta: { country_code: "MY", hours: "Mon–Fri 09:00–18:00" } }),
  item("office", { zh: "印度尼西亚 · 雅加达办公室", en: "Indonesia · Jakarta" }, { body: ADDR, meta: { country_code: "ID", hours: "Mon–Fri 09:00–18:00" } }),
  item("office", { zh: "泰国 · 曼谷办公室", en: "Thailand · Bangkok" }, { body: ADDR, meta: { country_code: "TH", hours: "Mon–Fri 09:00–18:00" } }),
  ...Array.from({ length: 8 }, (_, i) =>
    item("partner", { zh: `合作酒店 ${i + 1}`, en: `Hotel Partner ${i + 1}` }, { meta: { placeholder: "true" } })),
];
