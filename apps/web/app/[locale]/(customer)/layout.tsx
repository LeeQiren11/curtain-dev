import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/layout/SiteHeader";
import { ChatwootWidget } from "@/components/layout/ChatwootWidget";
import { FloatingContact } from "@/components/ui/FloatingContact";
import { getContactChannels } from "@/lib/contact/channels";
import { COUNTRY_COOKIE } from "@/lib/i18n/config";

/**
 * 客户端布局（与公开站一致）。悬浮联系按钮的渠道来自 contact_channels（按国家，A8）。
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
      <FloatingContact channels={channels} country={country} />
      <ChatwootWidget />
    </>
  );
}
