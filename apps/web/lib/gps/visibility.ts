import type { GpsPoint } from "./types";

/**
 * 客户可见轨迹过滤（13.4）：
 *  - 只给“包裹已绑定贴片 且 批次已进入 in_transit 及之后”的包裹显示（调用方判断）；
 *  - 出库前的点不展示：recorded_at 早于 departedAt 的点丢弃；
 *  - 仓库围栏内的点不展示；
 *  - 输出不含电量、贴片编号。
 * TODO(question): warehouses 表没有坐标字段，仓库围栏的经纬度与半径存放位置待确认；确认前 fences 传空数组。
 */
export type Fence = { lat: number; lng: number; radiusM: number };
export type CustomerTrackPoint = { lat: number; lng: number; recorded_at: string; source: GpsPoint["source"] };

export const CUSTOMER_VISIBLE_BATCH_STATUSES = ["in_transit", "dest_customs", "delivered"] as const;
export const CUSTOMER_VISIBLE_PARCEL_STATUSES = ["gps_attached", "delivered"] as const;

export function toCustomerTrack(points: GpsPoint[], departedAt: Date, fences: Fence[] = []): CustomerTrackPoint[] {
  return points
    .filter((p) => new Date(p.recorded_at) >= departedAt)
    .filter((p) => !fences.some((f) => distanceM(p, f) <= f.radiusM))
    .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
    .map(({ lat, lng, recorded_at, source }) => ({ lat, lng, recorded_at, source }));
}

function distanceM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
