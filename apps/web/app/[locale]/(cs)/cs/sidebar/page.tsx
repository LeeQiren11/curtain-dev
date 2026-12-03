import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { CustomerPanel } from "@/components/cs/CustomerPanel";
import { verifySidebarToken } from "@/lib/chatwoot/sidebar-token";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * 客服侧栏（12.5）：可被外部客服工具以 iframe 嵌入。
 * iframe 中拿不到本站登录 Cookie，所以不用会话守卫，而是校验短时效签名令牌 ?token=（内含 conversation_id）。
 * 只读，不含出厂价、加价率（12.7）。站内收件箱直接显示同一面板。
 */
export const dynamic = "force-dynamic";

export default async function SidebarPage({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token } = await searchParams;
  let payload: ReturnType<typeof verifySidebarToken> = null;
  try { payload = verifySidebarToken(token); } catch { payload = null; }
  if (!payload || !/^[0-9a-f-]{36}$/i.test(payload.conversation_id)) notFound();
  let admin: ReturnType<typeof createAdminClient>;
  try { admin = createAdminClient(); } catch { notFound(); }
  return (
    <main className="min-h-dvh bg-paper">
      <CustomerPanel conversationId={payload.conversation_id} locale={locale} client={admin} compact />
    </main>
  );
}
