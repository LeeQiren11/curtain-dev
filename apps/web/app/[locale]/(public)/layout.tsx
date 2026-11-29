import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { ChatwootWidget } from "@/components/layout/ChatwootWidget";
import { CountrySelect } from "@/components/layout/CountrySelect";
import { FloatingContact } from "@/components/ui/FloatingContact";

/**
 * 公开站布局。悬浮联系按钮的渠道来自 contact_channels（按国家），T16 接数据；框架阶段只显示网页聊天。
 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
      <CountrySelect />
      <FloatingContact channels={[]} />
      <ChatwootWidget />
    </>
  );
}
