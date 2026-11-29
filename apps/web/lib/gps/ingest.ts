import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getGpsProvider } from "./index";
import type { GpsPoint } from "./types";

/**
 * 轨迹入库（13.3）。Webhook 与轮询共用：
 *  - 按 tag_code 找 gps_tags.id；
 *  - 写入 tracking_points，(tag_id, recorded_at) 唯一约束去重；
 *  - 更新 last_seen_at；电量 < 20% 置 signal_abnormal，恢复上报回到 active。
 * 不直接判定丢失：lost 只能由仓库或 admin 手工标记。
 */
const LOW_BATTERY = 20;
const SILENCE_HOURS = 24;
const ACTIVE_TAG_STATUSES = ["bound", "active", "signal_abnormal"];

export async function ingestPoints(points: GpsPoint[]) {
  if (points.length === 0) return { inserted: 0 };
  const db = createAdminClient();
  const codes = [...new Set(points.map((p) => p.tagId))];
  const { data: tags, error } = await db.from("gps_tags").select("id, tag_code, status").in("tag_code", codes);
  if (error) throw new Error(`gps_ingest_failed: ${error.message}`);
  const byCode = new Map((tags ?? []).map((t: { id: string; tag_code: string }) => [t.tag_code, t.id]));

  const rows = points.flatMap((p) => {
    const tag_id = byCode.get(p.tagId);
    if (!tag_id) return [];
    return [
      {
        tag_id,
        lat: p.lat,
        lng: p.lng,
        accuracy_m: p.accuracy_m ?? null,
        battery_pct: p.battery_pct ?? null,
        source: p.source,
        recorded_at: p.recorded_at,
        raw: p,
      },
    ];
  });
  if (rows.length === 0) return { inserted: 0 };
  const { error: e2 } = await db.from("tracking_points").upsert(rows, { onConflict: "tag_id,recorded_at", ignoreDuplicates: true });
  if (e2) throw new Error(`gps_ingest_failed: ${e2.message}`);

  for (const code of codes) {
    const id = byCode.get(code);
    if (!id) continue;
    const latest = points.filter((p) => p.tagId === code).sort((a, b) => b.recorded_at.localeCompare(a.recorded_at))[0];
    if (!latest) continue;
    const abnormal = latest.battery_pct !== undefined && latest.battery_pct < LOW_BATTERY;
    await db
      .from("gps_tags")
      .update({ last_seen_at: latest.recorded_at, status: abnormal ? "signal_abnormal" : "active" })
      .eq("id", id)
      .in("status", ACTIVE_TAG_STATUSES);
    // TODO(T14): abnormal 时发送 gps_signal_abnormal 通知（仓库、客服）
  }
  return { inserted: rows.length };
}

export async function syncActiveTags() {
  const db = createAdminClient();
  const { data: tags, error } = await db
    .from("gps_tags")
    .select("id, tag_code, last_seen_at, activated_at")
    .in("status", ACTIVE_TAG_STATUSES);
  if (error) throw new Error(`gps_sync_failed: ${error.message}`);

  const provider = getGpsProvider();
  const now = new Date();
  let inserted = 0;
  const silent: string[] = [];
  for (const t of (tags ?? []) as { id: string; tag_code: string; last_seen_at: string | null; activated_at: string | null }[]) {
    const from = new Date(t.last_seen_at ?? t.activated_at ?? now.getTime() - 24 * 3600_000);
    const points = await provider.getTrack(t.tag_code, from, now);
    inserted += (await ingestPoints(points)).inserted;
    const lastSeen = points.at(-1)?.recorded_at ?? t.last_seen_at;
    if (lastSeen && now.getTime() - new Date(lastSeen).getTime() > SILENCE_HOURS * 3600_000) silent.push(t.id);
  }
  if (silent.length) {
    await db.from("gps_tags").update({ status: "signal_abnormal" }).in("id", silent);
    // TODO(T14): 发送 gps_signal_abnormal 通知
  }
  return { tags: tags?.length ?? 0, inserted, silent: silent.length };
}
