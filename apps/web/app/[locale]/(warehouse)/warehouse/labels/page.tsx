import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { PageHeader } from "@/components/site/PageHero";

type PickRow = { order_no: string | null; recipient_code: string | null; dest_country: string | null; ref_no: string | null; sub_order_status: string | null; release_ready: boolean | null };

// 包装标签：按平台订单号汇总仓库内的备货单，打印外箱标签（订单号与客户看到的一致）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("labels");
  const tb = await getTranslations("backoffice");
  const db = await createClient();
  const { data, error } = await db
    .from("v_warehouse_pick")
    .select("order_no, recipient_code, dest_country, ref_no, sub_order_status, release_ready")
    .limit(500);

  const groups = new Map<string, { recipient: string; country: string; refs: Set<string>; statuses: Set<string>; ready: boolean }>();
  for (const r of (data ?? []) as PickRow[]) {
    if (!r.order_no) continue;
    const g = groups.get(r.order_no) ?? { recipient: r.recipient_code ?? "", country: r.dest_country ?? "", refs: new Set(), statuses: new Set(), ready: Boolean(r.release_ready) };
    if (r.ref_no) g.refs.add(r.ref_no);
    if (r.sub_order_status) g.statuses.add(r.sub_order_status);
    groups.set(r.order_no, g);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: t("title") }]} title={t("title")} meta={t("intro")} />
      {error && <p className="text-sm">■ {t("loadFailed")}</p>}
      {!error && groups.size === 0 && <p className="py-10 text-center text-sm text-gray-500">{t("empty")}</p>}
      <ul className="grid gap-3 tablet:grid-cols-2">
        {[...groups.entries()].map(([no, g]) => (
          <li key={no}>
            <Link href={`/warehouse/labels/${encodeURIComponent(no)}`} className="flex flex-col gap-2 border border-gray-100 bg-paper p-4 hover:border-accent">
              <span className="font-mono text-base tracking-wide">{no}</span>
              <span className="text-xs text-gray-500">{t("recipient")} {g.recipient} · {t("dest")} {g.country} · {t("subOrders")} {g.refs.size}</span>
              <span className="text-xs">{g.ready ? `● ${t("ready")}` : `○ ${t("notReady")}`}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
