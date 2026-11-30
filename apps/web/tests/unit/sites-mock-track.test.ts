import { expect, it } from "vitest";
import { mockShipmentTrack } from "@/lib/sites-backend/mock-shipment-track";

it("bounds demo points to departure and delivery and returns no device metadata", () => {
  const window = {
    dest_country: "ID",
    departed_at: "2026-11-01 00:00:00",
    delivered_at: "2026-11-01 06:00:00",
  };
  expect(mockShipmentTrack(window, Date.parse("2026-10-31T23:59:59Z"))).toEqual([]);
  const points = mockShipmentTrack(window, Date.parse("2026-11-20T00:00:00Z"));
  expect(points.map(({ recorded_at }) => recorded_at)).toEqual(
    ["2026-11-01T00:00:00.000Z", "2026-11-01T06:00:00.000Z"],
  );
  expect(Object.keys(points[0] ?? {}).sort()).toEqual(["lat", "lng", "recorded_at", "source"]);
  expect(mockShipmentTrack({ ...window, dest_country: "ZZ" })).toEqual([]);
});
