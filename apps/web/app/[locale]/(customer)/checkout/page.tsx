import { Breadcrumbs } from "@/components/site/PageHero";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { requireArea } from "@/lib/auth/guard";
import { requireStageAOpen } from "@/lib/stage/guard";
import { usableCountries, type AccountRow } from "@/lib/payments/accounts";
import type { Locale } from "@/lib/i18n/config";
import { getSession } from "@/lib/auth/session";
import { loadCountryFx, resolveCountryFx } from "@/lib/pricing/local-fx";
import { CheckoutClient } from "./CheckoutClient";

// checkout — 任务 T09：收货信息 + 付款方案 + 调用 fn_create_order
// 阶段 A：结算入口关闭，直接访问回首页（手册 A2）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const tsite = await getTranslations("site");
  requireStageAOpen(locale);
  await requireArea(l, "customer", "/checkout");

  const db = await createClient();
  // 已开放国家（用于国家选择）
  const { data: countries } = await db.from("countries").select("code, currency, tax_label, tax_rate").eq("enabled", true).order("sort");

  // 只有"真能收钱"的国家才允许下单：占位账户（PLACEHOLDER / 纯零账号）一律排除，
  // 否则客户会拿到一个假账号去打款。真实账户导入后自动放行，不需要改代码。
  const { data: accounts } = await db
    .from("payment_accounts")
    .select("country_code, type, account_name, account_no, qr_image_url, details")
    .eq("is_active", true);
  const payable = usableCountries((accounts ?? []) as unknown as AccountRow[]);

  // 今日汇率（本币预估）与默认国家：客户资料国家 → 访客选择 → IP
  const fx = await loadCountryFx();
  const rateOf = new Map(fx.map((f) => [f.country, f.rate]));
  const session = await getSession();
  const { data: me } = session
    ? await db.from("profiles").select("country_code").eq("id", session.userId).maybeSingle()
    : { data: null };
  const visitor = await resolveCountryFx(fx.filter((f) => payable.has(f.country)), me?.country_code ?? null);

  const tp = await getTranslations("page");
  return (
    <div className="flex flex-col gap-4">
    <Breadcrumbs crumbs={[{ href: "/", label: tsite("nav.home") }, { href: "/cart", label: tp("cart") }, { label: tp("checkout") }]} />
    <CheckoutClient
      defaultCountry={visitor?.country ?? null}
      countries={(countries ?? [])
        .filter((c) => payable.has(c.code))
        .map((c) => ({ code: c.code, currency: c.currency, taxLabel: c.tax_label, taxRate: Number(c.tax_rate ?? 0), rate: rateOf.get(c.code) ?? null }))}
    />
    </div>
  );
}
