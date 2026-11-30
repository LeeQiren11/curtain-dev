import type { CustomerTrackPoint } from "@/lib/gps/visibility";

const hour = 3_600_000;
const origin = { lat: 30.63, lng: 122.07 };
const destinations: Record<string, { lat: number; lng: number }> = {
  VN: { lat: 10.77, lng: 106.7 },
  ID: { lat: -6.08, lng: 106.88 },
};

export function mockShipmentTrack(
  window: { dest_country: string; departed_at: string; delivered_at: string | null },
  now = Date.now(),
): CustomerTrackPoint[] {
  const parse = (stamp: string) => Date.parse(stamp.replace(" ", "T") + "Z");
  const from = parse(window.departed_at);
  const destination = destinations[window.dest_country];
  const deliveredAt = window.delivered_at ? parse(window.delivered_at) : null;
  const end = Math.min(now, deliveredAt ?? now);
  if (!destination || !Number.isFinite(from) || !Number.isFinite(end) || end < from) return [];

  const duration = deliveredAt === null ? 7 * 24 * hour : Math.max(1, deliveredAt - from);
  const elapsed = Math.min(end - from, duration);
  const step = Math.max(6 * hour, Math.ceil(duration / 28));
  const offsets = Array.from({ length: Math.floor(elapsed / step) + 1 }, (_, i) => i * step);
  if (deliveredAt === end && offsets.at(-1) !== elapsed) offsets.push(elapsed);
  return offsets.map((offset) => {
    const ratio = offset / duration;
    return {
      lat: origin.lat + (destination.lat - origin.lat) * ratio,
      lng: origin.lng + (destination.lng - origin.lng) * ratio,
      recorded_at: new Date(from + offset).toISOString(),
      source: "gps",
    };
  });
}
