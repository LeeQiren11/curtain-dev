import { Breadcrumbs } from "@/components/site/PageHero";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { requireStageAOpen } from "@/lib/stage/guard";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { loadCountryFx, resolveCountryFx } from "@/lib/pricing/local-fx";
import { CartClient } from "./CartClient";

// cart — 任务 T09：购物车（客户端组件负责 localStorage 交互）
// 阶段 A：购物车入口关闭，直接访问回首页（手册 A2）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tsite = await getTranslations("site");
  requireStageAOpen(locale);
  const tp = await getTranslations("page");
  // 按客户国家显示本币参考价（今日汇率；下单时锁定）
  const session = await getSession();
  let profileCountry: string | null = null;
  if (session) {
    const db = await createClient();
    const { data } = await db.from("profiles").select("country_code").eq("id", session.userId).maybeSingle();
    profileCountry = data?.country_code ?? null;
  }
  const fx = await resolveCountryFx(await loadCountryFx(), profileCountry);
  const local = fx && fx.currency !== "USD" && fx.rate ? { currency: fx.currency, usdToLocal: fx.rate } : null;
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[{ href: "/", label: tsite("nav.home") }, { href: "/factories", label: tsite("nav.catalog") }, { label: tp("cart") }]} />
      <CartClient local={local} />
    </div>
  );
}
