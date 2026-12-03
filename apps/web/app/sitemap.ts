import type { MetadataRoute } from "next";
import { LOCALES } from "@/lib/i18n/config";
import { siteBaseUrl } from "@/lib/seo/alternates";

/**
 * 站点地图（手册 A7）。
 * 只列公开端静态路由（11.1）。厂家详情页与产品详情页需要从数据库枚举，
 * 待 A1 恢复公开数据后再补；此处不做数据库调用，保证构建与运行都不依赖数据。
 */
const PUBLIC_PATHS = ["", "/factories", "/about", "/manufacturers", "/exhibitions", "/showrooms", "/offices", "/service"] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const base = siteBaseUrl();
  return PUBLIC_PATHS.flatMap((path) =>
    LOCALES.map((locale) => ({
      url: `${base}/${locale}${path}`,
      changeFrequency: "weekly" as const,
      priority: path === "" ? 1 : 0.8,
      alternates: {
        languages: Object.fromEntries(LOCALES.map((l) => [l, `${base}/${l}${path}`])),
      },
    })),
  );
}
