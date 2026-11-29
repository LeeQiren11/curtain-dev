import { describe, expect, it } from "vitest";
import { createMockProvider } from "@/lib/gps/providers/mock";
import { toCustomerTrack } from "@/lib/gps/visibility";
import { hmacSha256Hex } from "@/lib/security/hmac";

describe("GPS mock 与客户可见性（13.1、13.4、13.7）", () => {
  const provider = createMockProvider("whsec");

  it("轨迹可复现", async () => {
    const from = new Date("2026-11-01T00:00:00Z");
    const to = new Date("2026-11-03T00:00:00Z");
    const a = await provider.getTrack("MOCK-1", from, to);
    const b = await provider.getTrack("MOCK-1", from, to);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(2);
  });

  it("出库前的点不展示，输出不含电量与贴片编号", async () => {
    const pts = await provider.getTrack("MOCK-1", new Date("2026-11-01T00:00:00Z"), new Date("2026-11-03T00:00:00Z"));
    const track = toCustomerTrack(pts, new Date("2026-11-02T00:00:00Z"));
    expect(track.every((p) => p.recorded_at >= "2026-11-02T00:00:00.000Z")).toBe(true);
    expect(Object.keys(track[0]!)).toEqual(["lat", "lng", "recorded_at", "source"]);
  });

  it("仓库围栏内的点被过滤", () => {
    const pts = [{ tagId: "MOCK-1", lat: 30.63, lng: 122.07, source: "gps" as const, recorded_at: "2026-11-02T01:00:00Z" }];
    expect(toCustomerTrack(pts, new Date(0), [{ lat: 30.63, lng: 122.07, radiusM: 1000 }])).toHaveLength(0);
  });

  it("伪造签名的 Webhook 被拒绝", async () => {
    const body = JSON.stringify({ points: [] });
    const bad = new Request("http://x", { method: "POST", body, headers: { "x-gps-signature": "deadbeef" } });
    await expect(provider.parseWebhook(bad)).rejects.toThrow("gps_webhook_unauthorized");
    const good = new Request("http://x", { method: "POST", body, headers: { "x-gps-signature": hmacSha256Hex("whsec", body) } });
    await expect(provider.parseWebhook(good)).resolves.toEqual([]);
  });
});
