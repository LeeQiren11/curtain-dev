import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/site/PageHero";
import { Barcode } from "@/components/order/Barcode";
import { PrintButton } from "@/components/order/PrintButton";

// 外箱标签（可打印）：平台订单号 + 条码 + 匿名收件代号 + 目的国 + SKU 数量。
// 不含客户姓名、电话、地址与价格（手册 21.3、1.1）；订单号与客户订单页、客服、财务看到的一致。
export default async function Page({ params, searchParams }: {
  params: Promise<{ locale: string; orderNo: string }>;
  searchParams: Promise<{ cartons?: string }>;
}) {
  const { locale, orderNo: raw } = await params;
  setRequestLocale(locale);
  const orderNo = decodeURIComponent(raw);
  const { cartons: rawCartons } = await searchParams;
  const cartons = Math.min(Math.max(Number.parseInt(rawCartons ?? "1", 10) || 1, 1), 50);
  const t = await getTranslations("labels");
  const tb = await getTranslations("backoffice");

  const db = await createClient();
  const { data } = await db
    .from("v_warehouse_pick")
    .select("order_no, recipient_code, dest_country, ref_no, sku_code, qty, release_ready")
    .eq("order_no", orderNo);
  if (!data || data.length === 0) notFound();
  const first = data[0]!;

  return (
    <div className="flex flex-col gap-6">
      <div className="no-print">
        <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { href: "/warehouse/labels", label: t("title") }, { label: orderNo }]} title={orderNo} meta={t("printHint")} />
        <form className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span>{t("cartons")}</span>
            <input name="cartons" type="number" min={1} max={50} defaultValue={cartons} className="min-h-touch w-28 rounded-field border border-gray-300 px-2" />
          </label>
          <button type="submit" className="min-h-touch border border-ink px-4 text-sm">{t("update")}</button>
          <PrintButton label={t("print")} />
        </form>
        {!first.release_ready && <p className="mt-3 text-sm">■ {t("notReadyWarn")}</p>}
      </div>

      <div className="flex flex-col gap-6 print:gap-0">
        {Array.from({ length: cartons }, (_, i) => (
          <article key={i} className="mx-auto flex w-full max-w-[150mm] flex-col gap-3 border-2 border-black bg-white p-5 text-black print:break-after-page">
            <div className="flex items-center justify-between border-b border-black pb-2">
              <span className="font-display text-lg font-semibold tracking-[0.18em]">VELUNO</span>
              <span className="text-xs">{t("carton")} {i + 1} / {cartons}</span>
            </div>
            <div className="flex flex-col items-center gap-1">
              <span className="text-xs uppercase tracking-widest">{t("orderNo")}</span>
              <span className="font-mono text-2xl font-semibold tracking-wider">{orderNo}</span>
              <Barcode value={orderNo} className="h-16 w-full" />
            </div>
            <div className="grid grid-cols-2 gap-2 border-t border-black pt-2 text-sm">
              <div><span className="block text-xs">{t("recipient")}</span><span className="font-mono text-lg">{first.recipient_code}</span></div>
              <div><span className="block text-xs">{t("dest")}</span><span className="text-lg">{first.dest_country}</span></div>
            </div>
            <table className="w-full border-t border-black text-xs">
              <thead><tr className="text-left"><th className="py-1">SKU</th><th>{t("subOrder")}</th><th className="text-right">{t("qty")}</th></tr></thead>
              <tbody>
                {data.map((r, j) => (
                  <tr key={j} className="border-t border-black/20">
                    <td className="py-1 font-mono">{r.sku_code}</td><td className="font-mono">{r.ref_no}</td><td className="text-right tabular-nums">{r.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </article>
        ))}
      </div>
    </div>
  );
}
