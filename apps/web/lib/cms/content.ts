import "server-only";
import { cache } from "react";
import { isSupabaseConfigured } from "@/lib/env.public";
import { createClient } from "@/lib/supabase/server";
import { asI18n, type I18nText } from "@/lib/i18n/pick";
import { DEFAULT_ITEMS, DEFAULT_PAGES } from "./defaults";
import type { CmsItem, CmsKind, SitePage, SiteSlug } from "./types";

/**
 * 网站内容读取（后台可编辑，见 0016_storefront_cms_cs_review.sql）。
 * 数据库未配置、表还没建或查询失败时退回 defaults.ts 的占位内容，页面永远不会因内容缺失而报错。
 */

function toMeta(v: unknown): Record<string, string> {
  if (!v || typeof v !== "object" || Array.isArray(v)) return {};
  const out: Record<string, string> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") out[k] = String(val);
  }
  return out;
}

const i18n = (v: unknown): I18nText => asI18n(v) ?? {};

export const getPage = cache(async (slug: SiteSlug): Promise<SitePage> => {
  const fallback = DEFAULT_PAGES[slug];
  if (!isSupabaseConfigured()) return fallback;
  try {
    const db = await createClient();
    const { data, error } = await db
      .from("site_pages")
      .select("slug, title, summary, body, hero_url")
      .eq("slug", slug)
      .maybeSingle();
    if (error || !data) return fallback;
    return {
      slug,
      title: i18n(data.title),
      summary: i18n(data.summary),
      body: i18n(data.body),
      hero_url: data.hero_url,
    };
  } catch {
    return fallback;
  }
});

function rowToItem(r: {
  id: string; kind: string; title: unknown; subtitle: unknown; body: unknown;
  image_url: string | null; link_url: string | null; meta: unknown; sort: number; is_active: boolean;
}): CmsItem {
  return {
    id: r.id,
    kind: r.kind as CmsKind,
    title: i18n(r.title),
    subtitle: i18n(r.subtitle),
    body: i18n(r.body),
    image_url: r.image_url,
    link_url: r.link_url,
    meta: toMeta(r.meta),
    sort: r.sort,
    is_active: r.is_active,
  };
}

/** 公开站：只返回启用中的条目（RLS 也会过滤）。 */
export const getItems = cache(async (kind: CmsKind): Promise<CmsItem[]> => {
  const fallback = DEFAULT_ITEMS.filter((i) => i.kind === kind);
  if (!isSupabaseConfigured()) return fallback;
  try {
    const db = await createClient();
    const { data, error } = await db
      .from("cms_items")
      .select("id, kind, title, subtitle, body, image_url, link_url, meta, sort, is_active")
      .eq("kind", kind)
      .eq("is_active", true)
      .order("sort");
    if (error || !data) return fallback;
    return data.map(rowToItem);
  } catch {
    return fallback;
  }
});

/** 后台：返回全部条目（含停用），失败返回空数组。 */
export async function getItemsForAdmin(kind: CmsKind): Promise<{ items: CmsItem[]; error: boolean }> {
  if (!isSupabaseConfigured()) return { items: [], error: true };
  const db = await createClient();
  const { data, error } = await db
    .from("cms_items")
    .select("id, kind, title, subtitle, body, image_url, link_url, meta, sort, is_active")
    .eq("kind", kind)
    .order("sort");
  if (error || !data) return { items: [], error: true };
  return { items: data.map(rowToItem), error: false };
}

/** 正文按空行分段 */
export function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}
