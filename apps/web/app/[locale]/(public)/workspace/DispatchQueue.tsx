import { getTranslations } from "next-intl/server";
import type { Locale } from "@/lib/i18n/config";
import type { CatalogDatabase } from "@/lib/sites-backend/catalog";
import { listDispatchWork } from "@/lib/sites-backend/dispatch";
import { saveDispatch } from "./actions";

const factoryNext: Record<string, string> = {
  dispatched: "accepted",
  accepted: "in_production",
  in_production: "shipped_to_warehouse",
};

export async function DispatchQueue({ db, actor, role, locale, feedback }: {
  db: CatalogDatabase; actor: string; role: "factory" | "warehouse"; locale: Locale; feedback?: string;
}) {
  const [rows, t] = await Promise.all([listDispatchWork(db, actor), getTranslations()]);
  const action = saveDispatch.bind(null, locale);
  return (
    <section className="space-y-4 border-t pt-6">
      <h2 className="text-lg font-medium">{t(role === "factory" ? "page.factoryDispatches" : "page.whInbound")}</h2>
      {feedback === "error" && <p role="alert">{t("errors.unknown_error")}</p>}
      {feedback === "ok" && <p role="status">{t("common.reviewSaved")}</p>}
      {!rows.length && <p>{t("common.empty")}</p>}
      {rows.map((row) => {
        const next = role === "factory" ? factoryNext[row.state] :
          row.state === "shipped_to_warehouse" ? "received" :
            row.state === "received" && row.release_ready === 1 ? "ready_for_batch" : null;
        const items = JSON.parse(row.items) as { sku_code: string; qty: number }[];
        return (
          <div key={row.id} className="space-y-3 border p-4">
            <p>{row.id} · {t(`subOrder.status.${row.state}`)}</p>
            <ul>{items.map((item, index) => (
              <li key={index}>{item.sku_code} · {new Intl.NumberFormat(locale).format(item.qty)}</li>
            ))}</ul>
            {row.tracking_no && <p>{row.carrier} · {row.tracking_no} · {row.expected_arrival}</p>}
            {next && (
              <form action={action} className="grid gap-3">
                <input type="hidden" name="id" value={row.id} />
                {next === "shipped_to_warehouse" && (
                  <>
                    <label className="grid gap-1">{t("subOrder.carrier")}<input name="carrier" maxLength={100} required className="min-h-touch border px-2" /></label>
                    <label className="grid gap-1">{t("subOrder.tracking")}<input name="tracking" maxLength={128} required className="min-h-touch border px-2" /></label>
                    <label className="grid gap-1">{t("subOrder.arrival")}<input name="arrival" type="date" required className="min-h-touch border px-2" /></label>
                  </>
                )}
                {next === "received" && (
                  <>
                    <label className="grid gap-1">{t("subOrder.weight")}<input name="grams" type="number" min={1} step={1} required className="min-h-touch border px-2" /></label>
                    <label className="grid gap-1">{t("subOrder.volume")}<input name="volume" type="number" min={1} step={1} required className="min-h-touch border px-2" /></label>
                  </>
                )}
                <div className="flex flex-wrap gap-3">
                  <button name="next" value={next} className="min-h-touch bg-ink px-4 text-paper">{t(`subOrder.status.${next}`)}</button>
                  {next === "received" && <button name="next" value="qc_failed" formNoValidate className="min-h-touch border px-4">{t("subOrder.status.qc_failed")}</button>}
                </div>
              </form>
            )}
          </div>
        );
      })}
    </section>
  );
}
