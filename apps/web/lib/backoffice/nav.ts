import { AREA_ROLES, type Area, type Role } from "@/lib/auth/roles";

/**
 * 后台导航：所有内部角色共用一个后台外壳，按角色显示各自能进入的区块。
 * 页面级权限仍由各端 layout 的 requireArea() 校验，数据隔离靠 RLS；这里只决定“显示哪些入口”。
 */
export type NavItem = { href: string; key: string };
export type NavSection = { area: Area | "home"; items: NavItem[] };

export const BACKOFFICE_NAV: NavSection[] = [
  { area: "home", items: [{ href: "/admin", key: "dashboard" }] },
  {
    area: "cs",
    items: [
      { href: "/cs/review", key: "csReview" },
      { href: "/cs/inbox", key: "csInbox" },
      { href: "/cs/quotes", key: "csQuotes" },
      { href: "/cs/orders/new", key: "csNewOrder" },
      { href: "/cs/shipments", key: "csShipments" },
    ],
  },
  {
    area: "finance",
    items: [
      { href: "/finance/payments", key: "finPayments" },
      { href: "/finance/orders", key: "finOrders" },
      { href: "/finance/settlements", key: "finSettlements" },
      { href: "/finance/reports", key: "finReports" },
    ],
  },
  {
    area: "factory",
    items: [
      { href: "/factory/dispatches", key: "factoryDispatches" },
      { href: "/factory/products", key: "factoryProducts" },
      { href: "/factory/albums", key: "factoryAlbums" },
      { href: "/factory/settlements", key: "factorySettlements" },
      { href: "/factory/profile", key: "factoryProfile" },
    ],
  },
  {
    area: "warehouse",
    items: [
      { href: "/warehouse/inbound", key: "whInbound" },
      { href: "/warehouse/labels", key: "whLabels" },
      { href: "/warehouse/batches", key: "whBatches" },
    ],
  },
  {
    area: "admin",
    items: [
      { href: "/admin/content", key: "adminContent" },
      { href: "/admin/cms/banner", key: "adminBanners" },
      { href: "/admin/cms/gallery", key: "adminGallery" },
      { href: "/admin/cms/partner", key: "adminPartners" },
      { href: "/admin/catalog", key: "adminCatalog" },
      { href: "/admin/albums", key: "adminAlbums" },
      { href: "/admin/payment-accounts", key: "adminPaymentAccounts" },
      { href: "/admin/online-payments", key: "adminOnlinePayments" },
      { href: "/admin/support", key: "adminSupport" },
      { href: "/admin/factories", key: "adminFactories" },
      { href: "/admin/products", key: "adminProducts" },
      { href: "/admin/pricing", key: "adminPricing" },
      { href: "/admin/countries", key: "adminCountries" },
      { href: "/admin/users", key: "adminUsers" },
      { href: "/admin/audit", key: "adminAudit" },
    ],
  },
];

export const STAFF_ROLES: readonly Role[] = ["factory", "warehouse", "finance", "cs", "cs_lead", "admin"];

/** 该角色在后台能看到的导航区块。admin 看全部；其他角色只看自己的区块。 */
export function navFor(role: Role): NavSection[] {
  return BACKOFFICE_NAV.filter((s) => s.area === "home" || (AREA_ROLES[s.area] as readonly Role[]).includes(role))
    // 管理员能进工厂端，但工厂端按本厂过滤，管理员看是空的，导航里不放，避免误解
    .filter((s) => !(role === "admin" && s.area === "factory"));
}
