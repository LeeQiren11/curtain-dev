import { connection } from "next/server";
import { Link, redirect } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { listCustomerOrders } from "@/lib/sites-backend/orders";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";

// orders — 任务 T15（见 docs/FRAMEWORK.md 任务→文件对照表）
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ page?: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const l = locale as Locale;
  await connection();
  const sites = await currentSitesAccount();
  if (sites.status === "anonymous") return redirect({ href: "/login", locale: l });
  if (sites.status === "denied" || (sites.status === "signed-in" && sites.account.role !== "customer")) {
    return redirect({ href: "/403", locale: l });
  }
  if (sites.status === "signed-in") {
    const requested = Number((await searchParams).page);
    const page = Number.isSafeInteger(requested) && requested > 0 && requested <= 1_000_000 ? requested : 1;
    const [{ orders, hasNext }, t] = await Promise.all([
      listCustomerOrders(sites.db, sites.account.userId, page),
      getTranslations(),
    ]);
    const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
    return (
      <section className="space-y-4">
        <h1 className="text-xl font-medium">{t("page.orders")}</h1>
        {orders.length === 0 && <p>{t("common.empty")}</p>}
        <ul className="divide-y">
          {orders.map((order) => (
            <li key={order.id}>
              <Link href={`/orders/${encodeURIComponent(order.id)}`} className="grid min-h-touch gap-2 py-4 tablet:grid-cols-2">
                <span className="break-all font-medium underline">{order.id}</span>
                <span>{t(`order.state.${order.payment_state}`)}</span>
                <time dateTime={order.created_at.replace(" ", "T") + "Z"}>
                  {date.format(new Date(order.created_at.replace(" ", "T") + "Z"))}
                </time>
                <span>{t(`payment.plan.${order.plan}`)}</span>
                <span>{new Intl.NumberFormat(locale, { style: "currency", currency: order.currency }).format(order.total_local)}</span>
              </Link>
            </li>
          ))}
        </ul>
        {(page > 1 || hasNext) && (
          <div className="flex gap-4">
            {page > 1 && <Link className="underline" href={{ pathname: "/orders", query: { page: page - 1 } }}>{t("common.previous")}</Link>}
            {hasNext && <Link className="underline" href={{ pathname: "/orders", query: { page: page + 1 } }}>{t("common.next")}</Link>}
          </div>
        )}
      </section>
    );
  }
  await requireArea(l, "customer", "/orders");
  return <PagePlaceholder titleKey="orders" task="T15" />;
}
