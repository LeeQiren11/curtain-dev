import { describe, expect, it } from "vitest";
import { reportRange } from "@/lib/finance/report";
import { checkAlbumSubmit, fitSize, spreadStart } from "@/lib/albums/shared";
import { BATCH_NEXT, customsNodesFor } from "@/lib/ops/tones";

const now = new Date("2026-12-03T08:00:00Z");
const U = "https://x.supabase.co/storage/v1/object/public/catalog-albums/f1/a/p1.jpg";

describe("reportRange", () => {
  it("defaults to year to date", () => expect(reportRange({}, now)).toEqual({ from: "2026-01-01", to: "2026-12-03", preset: "year" }));
  it("month preset", () => expect(reportRange({ preset: "month" }, now).from).toBe("2026-12-01"));
  it("quarter preset is last three months", () => expect(reportRange({ preset: "quarter" }, now).from).toBe("2026-10-01"));
  it("accepts a valid custom range", () => expect(reportRange({ from: "2026-02-01", to: "2026-03-01" }, now)).toEqual({ from: "2026-02-01", to: "2026-03-01", preset: null }));
  it("rejects reversed, malformed or too long ranges", () => {
    expect(reportRange({ from: "2026-03-01", to: "2026-02-01" }, now).preset).toBe("year");
    expect(reportRange({ from: "2026-3-1", to: "2026-04-01" }, now).preset).toBe("year");
    expect(reportRange({ from: "2022-01-01", to: "2026-01-01" }, now).preset).toBe("year");
  });
});

describe("album helpers", () => {
  const base = { category: "curtain", title: { zh: "2026 新品" }, source: "images" as const, pdfUrl: null, pages: [U] };
  it("accepts a valid image album", () => expect(checkAlbumSubmit(base)).toEqual({ ok: true }));
  it("requires category, Chinese title and pages", () => {
    expect(checkAlbumSubmit({ ...base, category: "x" })).toEqual({ ok: false, error: "category_required" });
    expect(checkAlbumSubmit({ ...base, title: { en: "x" } })).toEqual({ ok: false, error: "name_zh_required" });
    expect(checkAlbumSubmit({ ...base, pages: [] })).toEqual({ ok: false, error: "album_pages_required" });
  });
  it("pdf albums need the original PDF", () => expect(checkAlbumSubmit({ ...base, source: "pdf" })).toEqual({ ok: false, error: "album_pdf_required" }));
  it("rejects files outside the album bucket", () =>
    expect(checkAlbumSubmit({ ...base, pages: ["https://evil.example/x.jpg"] })).toEqual({ ok: false, error: "album_file_invalid" }));
  it("fitSize scales down only", () => {
    expect(fitSize(3200, 1600)).toEqual({ width: 1600, height: 800 });
    expect(fitSize(800, 600)).toEqual({ width: 800, height: 600 });
  });
  it("spreadStart keeps the cover alone and pairs later pages", () => {
    expect(spreadStart(0, true)).toBe(0);
    expect(spreadStart(1, true)).toBe(1);
    expect(spreadStart(2, true)).toBe(1);
    expect(spreadStart(3, true)).toBe(3);
    expect(spreadStart(2, false)).toBe(2);
  });
});

describe("batch flow", () => {
  it("packing has no manual next step (GPS binding moves it)", () => expect(BATCH_NEXT.packing).toBeUndefined());
  it("customs nodes follow order", () => {
    expect(customsNodesFor("export_customs", [])).toEqual(["exported"]);
    expect(customsNodesFor("export_customs", ["exported"])).toEqual(["released"]);
    expect(customsNodesFor("dest_customs", [])).toEqual(["cleared"]);
    expect(customsNodesFor("in_transit", [])).toEqual([]);
  });
});
