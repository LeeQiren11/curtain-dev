import { describe, expect, it } from "vitest";
import { fetchUsdRates, parseErApi, parseFawaz, toLocal } from "@/lib/pricing/fx";

const er = { result: "success", base_code: "USD", rates: { USD: 1, VND: 26150.5, IDR: 16420.1, THB: 32.4, MYR: 4.41, CNY: 7.2, BAD: -1 } };
const fawaz = { date: "2026-12-03", usd: { vnd: 26100, idr: 16400, thb: 32.3, myr: 4.4, "1inch": 3 } };

const res = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("每日汇率（0023）", () => {
  it("解析 open.er-api.com，丢弃非法数值", () => {
    const r = parseErApi(er)!;
    expect(r.VND).toBe(26150.5);
    expect(r.BAD).toBeUndefined();
    expect(parseErApi({ result: "error" })).toBeNull();
    expect(parseErApi({ result: "success", base_code: "EUR", rates: { VND: 1 } })).toBeNull();
  });

  it("解析 fawazahmed0，币种转大写", () => {
    const r = parseFawaz(fawaz)!;
    expect(r.THB).toBe(32.3);
    expect(Object.keys(r)).not.toContain("1INCH");
    expect(parseFawaz({})).toBeNull();
  });

  it("主源成功只返回需要的币种", async () => {
    const f = (async () => res(er)) as unknown as typeof fetch;
    const r = await fetchUsdRates(["VND", "THB", "MYR", "IDR"], f);
    expect(r).toEqual({ ok: true, source: "open.er-api.com", rates: { VND: 26150.5, THB: 32.4, MYR: 4.41, IDR: 16420.1 } });
  });

  it("主源失败时用备用源", async () => {
    const f = (async (url: string) => (String(url).includes("er-api") ? res({}, 503) : res(fawaz))) as unknown as typeof fetch;
    const r = await fetchUsdRates(["VND"], f);
    expect(r.ok && r.source).toBe("fawazahmed0/exchange-api");
  });

  it("全部失败返回错误", async () => {
    const f = (async () => { throw new Error("net"); }) as unknown as typeof fetch;
    const r = await fetchUsdRates(["VND"], f);
    expect(r.ok).toBe(false);
  });

  it("本币金额与数据库同一口径 round(USD × 汇率, 2)", () => {
    expect(toLocal(10.01, "THB", 32.4)).toBe(324.32);
    expect(toLocal(10, "USD", 99)).toBe(10);
  });
});
