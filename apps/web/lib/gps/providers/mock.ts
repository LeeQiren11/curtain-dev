import { verifyHexSignature } from "@/lib/security/hmac";
import type { GpsPoint, GpsProvider } from "../types";

/**
 * mock 供应商（13.1：第一阶段先用 mock 开发全部页面和同步逻辑）。
 * - 编号以 "MOCK-" 开头视为有效贴片；
 * - 轨迹在 上海港 → 胡志明市 之间按时间线性生成，结果可复现，便于测试；
 * - Webhook：请求体 {"points": GpsPoint[]}，头 x-gps-signature = HMAC-SHA256(body, GPS_WEBHOOK_SECRET)。
 */
const FROM = { lat: 30.63, lng: 122.07 };
const TO = { lat: 10.77, lng: 106.7 };

function pointAt(tagId: string, t: Date, ratio: number): GpsPoint {
  const r = Math.min(1, Math.max(0, ratio));
  return {
    tagId,
    lat: +(FROM.lat + (TO.lat - FROM.lat) * r).toFixed(5),
    lng: +(FROM.lng + (TO.lng - FROM.lng) * r).toFixed(5),
    accuracy_m: 500,
    source: "gps",
    battery_pct: Math.round(100 - r * 60),
    recorded_at: t.toISOString(),
  };
}

export function createMockProvider(secret?: string): GpsProvider {
  return {
    name: "mock",
    async validateTag(tagId) {
      return tagId.startsWith("MOCK-") ? { ok: true } : { ok: false, reason: "gps_tag_unknown" };
    },
    async activate() {},
    async getLastPosition(tagId) {
      const now = new Date();
      return pointAt(tagId, now, 0.5);
    },
    async getTrack(tagId, from, to) {
      const out: GpsPoint[] = [];
      const span = to.getTime() - from.getTime();
      if (span <= 0) return out;
      const step = 6 * 60 * 60 * 1000; // 每 6 小时一个点，模拟海运低频上报
      for (let t = from.getTime(); t <= to.getTime(); t += step) {
        out.push(pointAt(tagId, new Date(t), (t - from.getTime()) / span));
      }
      return out;
    },
    async parseWebhook(req) {
      const body = await req.text();
      if (!verifyHexSignature(secret, body, req.headers.get("x-gps-signature"))) {
        throw new Error("gps_webhook_unauthorized");
      }
      const json = JSON.parse(body) as { points?: GpsPoint[] };
      return Array.isArray(json.points) ? json.points : [];
    },
  };
}
