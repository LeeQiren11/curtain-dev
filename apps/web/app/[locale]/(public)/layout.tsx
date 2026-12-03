import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { CountrySelect } from "@/components/layout/CountrySelect";
import { SiteContact } from "@/components/contact/SiteContact";

/**
 * 公开站布局。悬浮联系按钮的渠道来自 contact_channels（按国家，A8）；
 * 未选国家或数据库未配置时只有网页聊天，不影响页面渲染。
 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl px-4 py-8">{children}</main>
      <SiteFooter />
      <CountrySelect />
      <SiteContact />
    </>
  );
}
