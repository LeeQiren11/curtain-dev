import type { ReactNode } from "react";
import { setRequestLocale } from "next-intl/server";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { CountrySelect } from "@/components/layout/CountrySelect";
import { SiteContact } from "@/components/contact/SiteContact";

/**
 * 品牌内容页布局（首页、平台介绍、厂家介绍、展会、展厅、办公室、服务说明）：
 * 与公开站共用页头页尾，但主体不加宽度限制，便于整幅轮播与头图。
 */
export default async function Layout({ children, params }: { children: ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <>
      <SiteHeader />
      <main>{children}</main>
      <SiteFooter />
      <CountrySelect />
      <SiteContact />
    </>
  );
}
