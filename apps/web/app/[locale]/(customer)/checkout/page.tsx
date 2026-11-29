import { connection } from "next/server";
import { redirect } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { listCheckoutMarkets } from "@/lib/sites-backend/orders";
import { setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";
import { CheckoutClient } from "./CheckoutClient";

// checkout — 任务 T09：收货信息 + 付款方案 + 调用 fn_create_order
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  await connection();
  const sites = await currentSitesAccount();
  if (sites.status === "anonymous") return redirect({ href: "/login", locale: l });
  if (sites.status === "denied" || (sites.status === "signed-in" && sites.account.role !== "customer")) {
    return redirect({ href: "/403", locale: l });
  }
  if (sites.status === "signed-in") {
    return <CheckoutClient countries={await listCheckoutMarkets(sites.db)} requestId={crypto.randomUUID()} />;
  }

  await requireArea(l, "customer", "/checkout");

  const db = await createClient();
  // 已开放国家（用于国家选择）
  const { data: countries } = await db.from("countries").select("code, currency").eq("enabled", true).order("sort");

  return <CheckoutClient countries={(countries ?? []).map((c) => ({ code: c.code, currency: c.currency }))} />;
}
