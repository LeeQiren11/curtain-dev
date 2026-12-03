import type { I18nText } from "@/lib/i18n/pick";

export const SITE_SLUGS = ["about", "manufacturers", "exhibitions", "showrooms", "offices", "service"] as const;
export type SiteSlug = (typeof SITE_SLUGS)[number];

export const CMS_KINDS = ["banner", "office", "partner", "exhibition", "showroom", "gallery", "support", "faq"] as const;
export type CmsKind = (typeof CMS_KINDS)[number];

/** 各类条目在后台可编辑的 meta 字段（自由文本）。 */
export const CMS_META_FIELDS: Record<CmsKind, readonly string[]> = {
  banner: ["tone"],
  office: ["country_code", "phone", "email", "hours", "map_url"],
  partner: [],
  exhibition: ["city", "date", "booth"],
  showroom: ["country_code", "phone", "hours", "map_url"],
  gallery: ["category"],
  support: ["channel", "hours"],
  faq: ["keywords", "topic"],
};

export type SitePage = {
  slug: SiteSlug;
  title: I18nText;
  summary: I18nText;
  body: I18nText;
  hero_url: string | null;
};

export type CmsItem = {
  id: string;
  kind: CmsKind;
  title: I18nText;
  subtitle: I18nText;
  body: I18nText;
  image_url: string | null;
  link_url: string | null;
  meta: Record<string, string>;
  sort: number;
  is_active: boolean;
};

export function isSiteSlug(v: string): v is SiteSlug {
  return (SITE_SLUGS as readonly string[]).includes(v);
}
export function isCmsKind(v: string): v is CmsKind {
  return (CMS_KINDS as readonly string[]).includes(v);
}
