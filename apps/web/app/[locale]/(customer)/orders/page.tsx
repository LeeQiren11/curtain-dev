import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { requireArea } from "@/lib/auth/guard";
import { requireStageAOpen } from "@/lib/stage/guard";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Link } from "@/lib/i18n/navigation";
import { formatMoney, formatDate } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";

type Row = {
  id: string;
  order_no: string;
  status: string;
  total_usd: number;
  display_currency: string;
  created_at: string;
};

const ORDER_TONE: Record<string, "done" | "active" | "todo" | "alert"> = {
  delivered: "done",
  completed: "done",
  cancelled: "todo",
  pending_payment: "active",
  payment_review: "active",
  confirmed: "active",
  in_fulfillment: "active",
  shipped: "active",
};

// orders — 客户订单列表（最小真实页）。只列出本人订单（RLS 保证），倒序；空状态引导去看厂家。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  requireStageAOpen(locale);
  await requireArea(l, "customer", "/orders");
  const t = await getTranslations("order");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("orders")
    .select("id, order_no, status, total_usd, display_currency, created_at")
    .order("created_at", { ascending: false });

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("ordersTitle")}</h1>

      {rows.length === 0 ? (
        <EmptyState
          title={t("noOrders")}
          action={
            <Link href="/factories" className="inline-flex min-h-touch items-center bg-ink px-6 text-sm text-paper">
              {t("browseFactories")}
            </Link>
          }
        />
      ) : (
        <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
          {rows.map((row) => (
            <li key={row.id}>
              <Link href={`/orders/${row.id}`} className="flex items-center justify-between gap-3 p-4">
                <div className="flex flex-col gap-1">
                  <span className="text-base">{row.order_no}</span>
                  <span className="text-xs text-gray-500 tabular-nums">{formatDate(row.created_at, l)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm tabular-nums">{formatMoney(row.total_usd, row.display_currency, l)}</span>
                  <Badge tone={ORDER_TONE[row.status] ?? "active"}>{t(`status.${row.status}`)}</Badge>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
