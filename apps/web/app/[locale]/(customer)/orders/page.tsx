import { connection } from "next/server";
import { Link, redirect } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { listCustomerOrders } from "@/lib/sites-backend/orders";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PagePlaceholder } from "@/components/layout/PagePlaceholder";
import { requireArea } from "@/lib/auth/guard";
import type { Locale } from "@/lib/i18n/config";

// orders — 任务 T15（见 docs/FRAMEWORK.md 任务→文件对照表）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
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
    const orders = await listCustomerOrders(sites.db, sites.account.userId);
    const t = await getTranslations();
    return (
      <section className="space-y-4">
        <h1 className="text-xl font-medium">{t("page.orders")}</h1>
        {orders.length === 0 && <p>{t("common.empty")}</p>}
        <ul className="divide-y">
          {orders.map((order) => (
            <li key={order.id}>
              <Link href={`/orders/${order.id}`} className="flex min-h-touch flex-wrap items-center justify-between gap-3 py-3 underline">
                <span>{order.id}</span>
                <span>{t(`payment.plan.${order.plan}`)}</span>
                <span>{new Intl.NumberFormat(locale, { style: "currency", currency: order.currency }).format(order.total_local)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );
  }
  await requireArea(l, "customer", "/orders");
  return <PagePlaceholder titleKey="orders" task="T15" />;
}
