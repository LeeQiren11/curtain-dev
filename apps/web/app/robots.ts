import type { MetadataRoute } from "next";
import { siteBaseUrl } from "@/lib/seo/alternates";

/**
 * robots（手册 A7）。取代原来的 public/robots.txt：
 * 静态文件无法知道部署域名，也就无法声明 sitemap 地址。
 * 内部端与 dev 预览页一律不抓取；/api/ 不抓取。
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        disallow: ["/*/factory/", "/*/warehouse/", "/*/finance/", "/*/cs/", "/*/admin/", "/*/dev/", "/api/"],
      },
    ],
    sitemap: `${siteBaseUrl()}/sitemap.xml`,
    host: siteBaseUrl(),
  };
}
