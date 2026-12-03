import { getTranslations } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/i18n/format";
import type { Locale } from "@/lib/i18n/config";

/**
 * 包裹与 GPS 位置（T15、13.4）：客户只能看到本人订单的包裹；轨迹点按 RLS 只返回出库（批次出发）之后的点。
 * 位置用 OpenStreetMap 链接展示，不引入地图库。
 */
export async function ParcelTracking({ orderId, locale }: { orderId: string; locale: string }) {
  const db = await createClient();
  const { data: parcels } = await db.from("parcels").select("id, label_no, status, cartons, gps_tag_id").eq("order_id", orderId).order("label_no");
  if (!parcels || parcels.length === 0) return null;
  const t = await getTranslations("tracking");
  const tp = await getTranslations("parcel");
  const tags = parcels.map((p) => p.gps_tag_id).filter((x): x is string => Boolean(x));
  const latest = new Map<string, { lat: number; lng: number; recorded_at: string }>();
  if (tags.length) {
    const { data: pts } = await db.from("tracking_points").select("tag_id, lat, lng, recorded_at").in("tag_id", tags).order("recorded_at", { ascending: false }).limit(200);
    for (const p of pts ?? []) if (!latest.has(p.tag_id)) latest.set(p.tag_id, p);
  }
  return (
    <section className="flex flex-col gap-3">
      <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("title")}</h2>
      <ul className="flex flex-col divide-y divide-gray-100 border border-gray-100">
        {parcels.map((p) => {
          const pt = p.gps_tag_id ? latest.get(p.gps_tag_id) : undefined;
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span className="flex flex-col">
                <span className="font-mono">{p.label_no}</span>
                <span className="text-xs text-gray-500">{tp.has(`status.${p.status}`) ? tp(`status.${p.status}`) : p.status}{p.cartons ? ` · ${t("cartons", { n: p.cartons })}` : ""}</span>
              </span>
              {pt ? (
                <a className="text-xs underline" target="_blank" rel="noopener noreferrer"
                  href={`https://www.openstreetmap.org/?mlat=${pt.lat}&mlon=${pt.lng}#map=6/${pt.lat}/${pt.lng}`}>
                  {t("lastSeen", { time: formatDateTime(pt.recorded_at, locale as Locale) })}
                </a>
              ) : <span className="text-xs text-gray-500">{t("noPosition")}</span>}
            </li>
          );
        })}
      </ul>
      <p className="text-xs text-gray-500">{t("hint")}</p>
    </section>
  );
}
