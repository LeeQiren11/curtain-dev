import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { ChatwootWidget } from "@/components/layout/ChatwootWidget";
import { FloatingContact } from "@/components/ui/FloatingContact";

/**
 * 客户端布局（与公开站一致）。悬浮联系按钮的渠道来自 contact_channels（按国家），T16 接数据；框架阶段只显示网页聊天。
 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
      <FloatingContact channels={[]} />
      <ChatwootWidget />
    </>
  );
}
