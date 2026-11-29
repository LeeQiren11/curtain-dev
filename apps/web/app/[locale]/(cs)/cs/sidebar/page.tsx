import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";
import { verifySidebarToken } from "@/lib/chatwoot/sidebar-token";

/**
 * 客服侧栏（12.5）：由 Chatwoot Dashboard App 以 iframe 嵌入。
 * iframe 中拿不到本站登录 Cookie，所以不用会话守卫，而是校验短时效签名令牌 ?token=。
 * 返回的数据不得含出厂价、加价率（12.7）。任务 T17。
 */
export default async function SidebarPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token } = await searchParams;
  let ok = false;
  try { ok = verifySidebarToken(token) !== null; } catch { ok = false; }
  if (!ok) notFound();
  return <PagePlaceholder titleKey="csSidebar" task="T17" />;
}
