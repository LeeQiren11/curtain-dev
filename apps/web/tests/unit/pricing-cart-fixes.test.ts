import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ client: vi.fn(), refresh: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
import { upsertPricingRule } from "@/lib/pricing/actions";

/** 记录查询链路的假 Supabase 客户端：只覆盖本 action 用到的方法。 */
function fakeDb(existing: { id: string } | null) {
  const calls: { op: string; args: unknown[] }[] = [];
  const chain = {
    select: (...a: unknown[]) => (calls.push({ op: "select", args: a }), chain),
    limit: (...a: unknown[]) => (calls.push({ op: "limit", args: a }), chain),
    eq: (...a: unknown[]) => (calls.push({ op: "eq", args: a }), chain),
    is: (...a: unknown[]) => (calls.push({ op: "is", args: a }), chain),
    maybeSingle: async () => ({ data: existing, error: null }),
    update: (...a: unknown[]) => (calls.push({ op: "update", args: a }), { eq: async (...b: unknown[]) => (calls.push({ op: "update.eq", args: b }), { error: null }) }),
    insert: async (...a: unknown[]) => (calls.push({ op: "insert", args: a }), { error: null }),
    upsert: async () => { throw new Error("upsert must not be used: pricing_rules_scope_uk is an expression index"); },
  };
  return { db: { from: () => chain }, calls };
}

function form(fields: Record<string, string>) {
  const d = new FormData();
  for (const [k, v] of Object.entries(fields)) d.set(k, v);
  return d;
}

describe("pricing rule save (ON CONFLICT bug)", () => {
  beforeEach(() => vi.resetAllMocks());

  it("updates the existing global rule instead of upserting", async () => {
    const { db, calls } = fakeDb({ id: "r1" });
    mocks.client.mockResolvedValue(db);
    expect(await upsertPricingRule({ ok: true }, form({ factoryId: "", category: "", markupRate: "0.2" }))).toEqual({ ok: true });
    expect(calls.filter((c) => c.op === "is").map((c) => c.args[0])).toEqual(["factory_id", "category"]);
    expect(calls.find((c) => c.op === "update")?.args[0]).toEqual({ markup_rate: 0.2 });
    expect(calls.find((c) => c.op === "update.eq")?.args).toEqual(["id", "r1"]);
    expect(calls.some((c) => c.op === "insert")).toBe(false);
  });

  it("inserts a new factory + category rule when none exists", async () => {
    const { db, calls } = fakeDb(null);
    mocks.client.mockResolvedValue(db);
    const fid = "00000000-0000-4000-8000-000000000009";
    expect(await upsertPricingRule({ ok: true }, form({ factoryId: fid, category: "sheer", markupRate: "0.15" }))).toEqual({ ok: true });
    expect(calls.filter((c) => c.op === "eq").map((c) => c.args)).toEqual([["factory_id", fid], ["category", "sheer"]]);
    expect(calls.find((c) => c.op === "insert")?.args[0]).toEqual({ factory_id: fid, category: "sheer", markup_rate: 0.15 });
  });

  it("rejects negative markup before touching the database", async () => {
    expect(await upsertPricingRule({ ok: true }, form({ markupRate: "-1" }))).toEqual({ ok: false, error: "invalid_markup" });
    expect(mocks.client).not.toHaveBeenCalled();
  });
});

describe("cart snapshot (checkout crash bug)", () => {
  it("returns the same array reference while localStorage is unchanged", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) },
      dispatchEvent: () => true,
    });
    const { getCartSnapshot, getCartServerSnapshot, addToCart } = await import("@/lib/cart/storage");
    expect(getCartSnapshot()).toBe(getCartSnapshot());
    expect(getCartServerSnapshot()).toBe(getCartServerSnapshot());
    addToCart("sku-1", 2);
    const a = getCartSnapshot();
    expect(a).toEqual([{ sku_id: "sku-1", qty: 2 }]);
    expect(getCartSnapshot()).toBe(a);
    addToCart("sku-1", 1);
    expect(getCartSnapshot()).not.toBe(a);
    vi.unstubAllGlobals();
  });
});
