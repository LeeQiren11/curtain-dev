import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/site/PageHero";
import { formatDateTime, formatMoney } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";

const TABS = ["pending", "approved", "rejected", "all"] as const;
type Tab = (typeof TABS)[number];

// 客服订单审核列表：新订单先由客服审核，通过后生成收款信息（一单一号，贯穿到包装）
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const { tab: rawTab } = await searchParams;
  const tab: Tab = (TABS as readonly string[]).includes(rawTab ?? "") ? (rawTab as Tab) : "pending";
  const t = await getTranslations("csReview");
  const tb = await getTranslations("backoffice");
  const to = await getTranslations("order");
  const tp = await getTranslations("payment");

  const db = await createClient();
  let q = db
    .from("orders")
    .select("id, order_no, created_at, country_code, total_usd, plan, status, payment_state, cs_review, source, consignee")
    .order("created_at", { ascending: false })
    .limit(100);
  if (tab === "pending") q = q.eq("cs_review", "pending").eq("status", "pending_payment");
  if (tab === "approved") q = q.eq("cs_review", "approved");
  if (tab === "rejected") q = q.eq("cs_review", "rejected");
  const { data: orders, error } = await q;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("title") }]} title={t("title")} meta={t("intro")} />
      <div className="flex gap-1 overflow-x-auto border-b border-gray-100" role="tablist">
        {TABS.map((k) => (
          <Link key={k} href={`/cs/review?tab=${k}`} role="tab" aria-selected={tab === k}
            className={`inline-flex min-h-touch items-center whitespace-nowrap px-4 text-sm ${tab === k ? "border-b-2 border-ink font-medium" : "text-gray-700"}`}>
            {t(`tabs.${k}`)}
          </Link>
        ))}
      </div>
      {error && <p className="text-sm">■ {t("loadFailed")}</p>}
      {!error && (orders ?? []).length === 0 && <p className="py-10 text-center text-sm text-gray-500">{t("empty")}</p>}
      <ul className="flex flex-col gap-3">
        {(orders ?? []).map((o) => {
          const c = (o.consignee ?? {}) as Record<string, string>;
          return (
            <li key={o.id}>
              <Link href={`/cs/review/${o.id}`} className="grid gap-2 border border-gray-100 bg-paper p-4 hover:border-accent tablet:grid-cols-[1.4fr_1fr_1fr_auto] tablet:items-center">
                <div className="flex flex-col">
                  <span className="font-mono text-sm tracking-wide">{o.order_no}</span>
                  <span className="text-xs text-gray-500 tabular-nums">{formatDateTime(o.created_at, l)}</span>
                </div>
                <div className="flex flex-col text-sm">
                  <span>{c.name ?? "—"}</span>
                  <span className="text-xs text-gray-500">{o.country_code} · {t(`source.${o.source}`)}</span>
                </div>
                <div className="flex flex-col text-sm">
                  <span className="tabular-nums">{formatMoney(Number(o.total_usd), "USD", l)}</span>
                  <span className="text-xs text-gray-500">{tp(`plan.${o.plan}`)}</span>
                </div>
                <div className="flex flex-col items-start gap-1 text-xs tablet:items-end">
                  <span>{o.cs_review === "pending" ? "○" : o.cs_review === "approved" ? "●" : "■"} {t(`state.${o.cs_review}`)}</span>
                  <span className="text-gray-500">{to(`status.${o.status}`)}</span>
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
