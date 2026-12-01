import { setRequestLocale, getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";

type Row = {
  id: string;
  order_no: string;
  status: string;
  payment_state: string;
  country_code: string;
  total_usd: number;
  display_currency: string;
  created_at: string;
};

const PAYMENT_TONE: Record<string, "done" | "active" | "todo" | "alert"> = {
  unpaid: "alert",
  first_review: "active",
  first_confirmed: "active",
  balance_review: "active",
  fully_paid: "done",
};

/**
 * 客服端订单列表（流程第 1 步：客户下单后客服能看到）。
 *
 * 可见范围由 RLS（fn_order_visible）决定：客服只看负责国家的订单。
 * 这里只读——改价与派单在后续实现，不在本页做，避免客服误操作影响金额。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("csOrders");
  const to = await getTranslations("order");
  const tp = await getTranslations("payment");

  if (!isSupabaseConfigured()) return <EmptyState title={t("unavailable")} />;

  const db = await createClient();
  const { data, error } = await db
    .from("orders")
    .select("id, order_no, status, payment_state, country_code, total_usd, display_currency, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return <EmptyState title={t("loadFailed")} />;
  const rows = (data ?? []) as unknown as Row[];

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-medium">{t("title")}</h1>

      {rows.length === 0 ? (
        <EmptyState title={t("empty")} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{t("orderNo")}</th>
                <th className="py-2 pr-4 font-normal">{t("country")}</th>
                <th className="py-2 pr-4 font-normal">{t("total")}</th>
                <th className="py-2 pr-4 font-normal">{t("status")}</th>
                <th className="py-2 pr-4 font-normal">{t("payment")}</th>
                <th className="py-2 font-normal">{t("createdAt")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-b border-gray-100">
                  <td className="py-2 pr-4">{row.order_no}</td>
                  <td className="py-2 pr-4">{row.country_code}</td>
                  <td className="py-2 pr-4 tabular-nums">
                    US${Number(row.total_usd).toFixed(2)}
                    <span className="ml-1 text-xs text-gray-500">{row.display_currency}</span>
                  </td>
                  <td className="py-2 pr-4">{to(`status.${row.status}`)}</td>
                  <td className="py-2 pr-4">
                    <Badge tone={PAYMENT_TONE[row.payment_state] ?? "todo"}>
                      {tp(`state.${row.payment_state}`)}
                    </Badge>
                  </td>
                  <td className="py-2 tabular-nums text-xs text-gray-500">
                    {new Date(row.created_at).toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
