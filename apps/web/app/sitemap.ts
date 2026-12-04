import type { MetadataRoute } from "next";
import { createClient as createSupabase } from "@supabase/supabase-js";
import { LOCALES } from "@/lib/i18n/config";
import { isSupabaseConfigured, publicEnv } from "@/lib/env.public";
import { siteBaseUrl } from "@/lib/seo/alternates";

/**
 * 站点地图（手册 A7）。
 * 公开静态页 + 已上架的产品、已审核的厂家与电子图册（读公开视图，匿名身份，RLS 生效）。
 * 数据库不可用时只列静态页，不影响站点。按请求生成（搜索引擎访问频率很低），构建时不连数据库。
 */
export const dynamic = "force-dynamic";

const PUBLIC_PATHS = ["", "/factories", "/about", "/manufacturers", "/exhibitions", "/showrooms", "/offices", "/service", "/privacy"] as const;

async function dynamicPaths(): Promise<{ path: string; priority: number }[]> {
  if (!isSupabaseConfigured()) return [];
  try {
    const db = createSupabase(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
      auth: { persistSession: false },
      global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(5000) }) },
    });
    const [skus, factories, albums] = await Promise.all([
      db.from("v_public_skus").select("id").limit(5000),
      db.from("v_public_factories").select("code").limit(1000),
      db.from("v_public_albums").select("id").limit(2000),
    ]);
    return [
      ...(factories.data ?? []).filter((f) => f.code).map((f) => ({ path: `/factories/${encodeURIComponent(f.code as string)}`, priority: 0.7 })),
      ...(skus.data ?? []).filter((s) => s.id).map((s) => ({ path: `/products/${s.id}`, priority: 0.6 })),
      ...(albums.data ?? []).filter((a) => a.id).map((a) => ({ path: `/albums/${a.id}`, priority: 0.5 })),
    ];
  } catch {
    return [];
  }
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteBaseUrl();
  const entries = [
    ...PUBLIC_PATHS.map((path) => ({ path, priority: path === "" ? 1 : 0.8 })),
    ...(await dynamicPaths()),
  ];
  return entries.flatMap(({ path, priority }) =>
    LOCALES.map((locale) => ({
      url: `${base}/${locale}${path}`,
      changeFrequency: "weekly" as const,
      priority,
      alternates: {
        languages: Object.fromEntries(LOCALES.map((l) => [l, `${base}/${l}${path}`])),
      },
    })),
  );
}
