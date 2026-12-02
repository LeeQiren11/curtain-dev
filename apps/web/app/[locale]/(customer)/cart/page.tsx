import { Breadcrumbs } from "@/components/site/PageHero";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireStageAOpen } from "@/lib/stage/guard";
import { CartClient } from "./CartClient";

// cart — 任务 T09：购物车（客户端组件负责 localStorage 交互）
// 阶段 A：购物车入口关闭，直接访问回首页（手册 A2）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tsite = await getTranslations("site");
  requireStageAOpen(locale);
  const tp = await getTranslations("page");
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[{ href: "/", label: tsite("nav.home") }, { href: "/factories", label: tsite("nav.catalog") }, { label: tp("cart") }]} />
      <CartClient />
    </div>
  );
}
