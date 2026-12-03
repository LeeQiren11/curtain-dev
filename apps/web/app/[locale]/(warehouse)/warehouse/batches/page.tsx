import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Field, Section, Stat, TableWrap, inputCls } from "@/components/ops/ui";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSession } from "@/lib/auth/session";
import { formatDate, formatNumber } from "@/lib/i18n/format";
import { createBatchAction, registerTagsAction, releaseSubOrderAction } from "@/lib/ops/actions";
import type { Locale } from "@/lib/i18n/config";
import { BATCH_TONE } from "@/lib/ops/tones";

type Batch = { id: string; batch_no: string; mode: string; dest_country: string; status: string; container_no: string | null; etd: string | null; eta: string | null; created_at: string; parcels: { count: number }[] };
type Pick = { sub_order_id: string; ref_no: string; sub_order_status: string; sku_code: string; qty: number; order_no: string; recipient_code: string | null; dest_country: string; release_ready: boolean };

/** 把 v_warehouse_pick 的逐 SKU 行按备货单合并 */
function groupPicks(rows: Pick[]) {
  const map = new Map<string, Pick & { lines: { sku: string; qty: number }[] }>();
  for (const r of rows) {
    const g = map.get(r.sub_order_id) ?? { ...r, lines: [] };
    g.lines.push({ sku: r.sku_code, qty: Number(r.qty) });
    map.set(r.sub_order_id, g);
  }
  return [...map.values()];
}

// 出货批次（T14、11.3）：建批次 → 拼货（只能加入“已放行”的备货单）→ 贴 GPS → 报关 → 运输 → 清关 → 送达
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("batches");
  const tb = await getTranslations("backoffice");
  const tbs = await getTranslations("batch");
  const ts = await getTranslations("subOrder");
  const tc = await getTranslations("contact");
  const session = await getSession();
  const db = await createClient();

  const [batchesRes, picksRes, countriesRes, tagsRes] = await Promise.all([
    db.from("shipment_batches").select("id, batch_no, mode, dest_country, status, container_no, etd, eta, created_at, parcels(count)")
      .order("created_at", { ascending: false }).limit(100),
    db.from("v_warehouse_pick").select("sub_order_id, ref_no, sub_order_status, sku_code, qty, order_no, recipient_code, dest_country, release_ready")
      .in("sub_order_status", ["received", "ready_for_batch"]).limit(1000),
    db.from("countries").select("code").eq("enabled", true).order("sort"),
    db.from("gps_tags").select("id", { count: "exact", head: true }).eq("status", "in_stock"),
  ]);
  if (batchesRes.error) return <EmptyState title={t("loadFailed")} />;
  const batches = (batchesRes.data ?? []) as unknown as Batch[];
  const picks = groupPicks((picksRes.data ?? []) as unknown as Pick[]);
  const ready = picks.filter((p) => p.sub_order_status === "ready_for_batch");
  const waiting = picks.filter((p) => p.sub_order_status === "received");
  const countries = (countriesRes.data ?? []).map((c) => c.code);
  const open = batches.filter((b) => b.status !== "delivered");

  return (
    <div className="flex flex-col gap-8">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("title") }]} title={t("title")} meta={t("intro")} />

      <div className="grid gap-3 tablet:grid-cols-4">
        <Stat label={t("stats.open")} value={open.length} />
        <Stat label={t("stats.ready")} value={ready.length} />
        <Stat label={t("stats.waitingBalance")} value={waiting.filter((w) => !w.release_ready).length} />
        <Stat label={t("stats.tags")} value={tagsRes.count ?? 0} />
      </div>

      <Section title={t("createTitle")}>
        <AdminForm action={createBatchAction} submitLabel={t("create")}>
          <div className="grid gap-3 tablet:grid-cols-3">
            <Field label={t("mode")}>
              <select name="mode" className={inputCls} defaultValue="sea_lcl">
                {(["sea_lcl", "sea_fcl", "air", "road"] as const).map((m) => <option key={m} value={m}>{t(`modes.${m}`)}</option>)}
              </select>
            </Field>
            <Field label={t("destCountry")}>
              <select name="destCountry" className={inputCls} required>
                {countries.map((c) => <option key={c} value={c}>{tc.has(`countries.${c}`) ? tc(`countries.${c}`) : c}</option>)}
              </select>
            </Field>
            <Field label={t("containerNo")}><input name="containerNo" maxLength={50} className={inputCls} /></Field>
            <Field label={t("blNo")}><input name="blNo" maxLength={50} className={inputCls} /></Field>
            <Field label="ETD"><input type="date" name="etd" className={inputCls} /></Field>
            <Field label="ETA"><input type="date" name="eta" className={inputCls} /></Field>
          </div>
        </AdminForm>
      </Section>

      <Section title={t("listTitle")}>
        {batches.length === 0 ? <p className="text-sm text-gray-500">{t("empty")}</p> : (
          <TableWrap>
            <table className="w-full min-w-[720px] text-sm">
              <thead className="bg-gray-50 text-left text-gray-500">
                <tr>
                  <th className="p-3 font-normal">{t("batchNo")}</th><th className="p-3 font-normal">{t("mode")}</th>
                  <th className="p-3 font-normal">{t("destCountry")}</th><th className="p-3 font-normal">{t("parcels")}</th>
                  <th className="p-3 font-normal">ETD / ETA</th><th className="p-3 font-normal">{t("status")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {batches.map((b) => (
                  <tr key={b.id} className="hover:bg-sand">
                    <td className="p-3"><Link href={`/warehouse/batches/${b.id}`} className="font-medium underline-offset-4 hover:underline">{b.batch_no}</Link>
                      {b.container_no && <span className="block text-xs text-gray-500">{b.container_no}</span>}</td>
                    <td className="p-3">{t(`modes.${b.mode}`)}</td>
                    <td className="p-3">{tc.has(`countries.${b.dest_country}`) ? tc(`countries.${b.dest_country}`) : b.dest_country}</td>
                    <td className="p-3 tabular-nums">{b.parcels?.[0]?.count ?? 0}</td>
                    <td className="p-3 tabular-nums">{b.etd ? formatDate(b.etd, l) : "—"} / {b.eta ? formatDate(b.eta, l) : "—"}</td>
                    <td className="p-3"><Badge tone={BATCH_TONE[b.status] ?? "todo"}>{tbs(`status.${b.status}`)}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
        )}
      </Section>

      <Section title={t("readyTitle")} aside={t("readyHint")}>
        {ready.length + waiting.length === 0 ? <p className="text-sm text-gray-500">{t("noReady")}</p> : (
          <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200 bg-paper">
            {[...ready, ...waiting].map((p) => (
              <li key={p.sub_order_id} className="flex flex-col gap-2 p-3 text-sm tablet:flex-row tablet:items-center tablet:justify-between">
                <div className="flex flex-col gap-1">
                  <span className="font-medium">{p.ref_no} · {p.order_no} {p.recipient_code && <span className="text-gray-500">({p.recipient_code})</span>}</span>
                  <span className="text-xs text-gray-500">
                    {tc.has(`countries.${p.dest_country}`) ? tc(`countries.${p.dest_country}`) : p.dest_country} · {p.lines.map((x) => `${x.sku} × ${formatNumber(x.qty, l)}`).join("，")}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge tone={p.sub_order_status === "ready_for_batch" ? "done" : p.release_ready ? "active" : "alert"}>
                    {p.sub_order_status === "ready_for_batch" ? ts("status.ready_for_batch") : p.release_ready ? ts("releaseReady") : t("awaitingBalance")}
                  </Badge>
                  {p.sub_order_status === "received" && p.release_ready && (
                    <AdminForm action={releaseSubOrderAction} submitLabel={t("release")}>
                      <input type="hidden" name="subOrderId" value={p.sub_order_id} />
                    </AdminForm>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t("tagsTitle")} aside={t("tagsInStock", { n: tagsRes.count ?? 0 })}>
        <AdminForm action={registerTagsAction} submitLabel={t("registerTags")}>
          <Field label={t("tagCodes")}>
            <textarea name="codes" rows={3} required placeholder="TIVE-0001, TIVE-0002" className="rounded-field border border-gray-300 bg-paper p-2 text-sm" />
          </Field>
          <Field label={t("provider")}>
            <select name="provider" className={inputCls} defaultValue="mock">
              <option value="mock">mock</option><option value="tive">Tive</option><option value="local_a">{t("providerLocal")}</option>
            </select>
          </Field>
        </AdminForm>
        {session?.role === "admin" && <p className="text-xs text-gray-500">{t("adminNote")}</p>}
      </Section>
    </div>
  );
}
