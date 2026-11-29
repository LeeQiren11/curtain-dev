import path from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");

/** Chatwoot 站点来源（NEXT_PUBLIC_CHATWOOT_URL）；未配置时只允许本站 */
function chatwootOrigin(): string {
  const raw = process.env.NEXT_PUBLIC_CHATWOOT_URL ?? "";
  try {
    return raw ? new URL(raw).origin : "";
  } catch {
    return "";
  }
}

function serverActionOrigins(): string[] {
  const raw = process.env.APP_BASE_URL;
  if (!raw) return [];
  try {
    const url = new URL(raw);
    return url.protocol === "https:" ? [url.host] : [];
  } catch {
    return [];
  }
}

/**
 * 低成本部署要点（见 docs/DEPLOY.md）：
 * - output: "standalone"：同一份产物既能放 Vercel，也能打成 Docker 镜像放到一台云服务器。
 * - images.unoptimized：不使用按次计费/吃 CPU 的运行时图片优化；
 *   缩略图与 WebP 在上传接口里一次性生成（T07A），列表页直接用缩略图。
 */
const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../../"),
  poweredByHeader: false,
  reactStrictMode: true,
  images: { unoptimized: true },
  experimental: { serverActions: { allowedOrigins: serverActionOrigins() } },
  async headers() {
    return [
      {
        // 全站：禁止被第三方页面嵌入。排除客服侧栏路径（两条 CSP 会取交集，侧栏将无法嵌入）
        source: "/((?!.*cs/sidebar).*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(self), geolocation=()" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
      {
        // 客服侧栏要被 Chatwoot 以 iframe 嵌入（12.5）。
        // 不使用 X-Frame-Options（ALLOWALL 不是标准值，且与全局 SAMEORIGIN 冲突）；
        // 改用 CSP frame-ancestors，只放行 Chatwoot 站点。
        source: "/:locale/cs/sidebar",
        headers: [
          {
            key: "Content-Security-Policy",
            value: `frame-ancestors 'self' ${chatwootOrigin()}`,
          },
        ],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
