import createIntlMiddleware from "next-intl/middleware";
import type { NextRequest } from "next/server";
import { routing } from "@/lib/i18n/routing";
import { refreshSession } from "@/lib/supabase/proxy";
import { PROTECTED_PREFIXES } from "@/lib/auth/roles";
import { LOCALES } from "@/lib/i18n/config";

/**
 * Next.js 16 的请求代理（原 middleware）。只做两件事：
 *  1. 语言前缀与语言判定（next-intl）；
 *  2. 仅对需要登录的路径刷新 Supabase 会话 Cookie——公开页面不访问数据库，省时省额度。
 * 角色校验不在这里做，而在各端 layout 中通过 requireArea() 完成（lib/auth/guard.ts）。
 */
const intl = createIntlMiddleware(routing);

export default async function proxy(request: NextRequest) {
  const response = intl(request);
  const path = stripLocale(request.nextUrl.pathname);
  if (PROTECTED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) {
    return refreshSession(request, response);
  }
  return response;
}

function stripLocale(pathname: string): string {
  const seg = pathname.split("/")[1];
  return seg && (LOCALES as readonly string[]).includes(seg) ? pathname.slice(seg.length + 1) || "/" : pathname;
}

export const config = {
  // 排除 API、Next 静态资源与带扩展名的文件
  matcher: ["/((?!api|_next|_vercel|.*\\..*).*)"],
};
