import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { ChatwootWidget } from "@/components/layout/ChatwootWidget";
import { CountrySelect } from "@/components/layout/CountrySelect";
import { FloatingContact } from "@/components/ui/FloatingContact";
import { getContactChannels } from "@/lib/contact/channels";
import { COUNTRY_COOKIE } from "@/lib/i18n/config";

/**
 * 公开站布局。悬浮联系按钮的渠道来自 contact_channels（按国家，A8）；
 * 未选国家或数据库未配置时只有网页聊天，不影响页面渲染。
 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const channels = await getContactChannels();
  const country = (await cookies()).get(COUNTRY_COOKIE)?.value;
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
      <CountrySelect />
      <FloatingContact channels={channels} country={country} />
      <ChatwootWidget />
    </>
  );
}
