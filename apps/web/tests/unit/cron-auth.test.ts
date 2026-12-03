import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const env = vi.hoisted(() => ({ value: {} as Record<string, string | undefined> }));
vi.mock("@/lib/env.server", () => ({ serverEnv: () => env.value }));

import { internalCronToken, isCronAuthorized } from "@/lib/security/http";

const req = (h?: string) => new Request("https://x/api/cron/payment-reminders", { headers: h ? { authorization: h } : {} });
const now = new Date("2026-12-03T10:15:00Z");

async function webCryptoToken(key: string, at: Date) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`cron:v1:${at.toISOString().slice(0, 13)}`));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, "0")).join("");
}

describe("cron auth", () => {
  afterEach(() => { env.value = {}; });
  it("accepts CRON_SECRET", () => {
    env.value = { CRON_SECRET: "s3cret" };
    expect(isCronAuthorized(req("Bearer s3cret"), now)).toBe(true);
    expect(isCronAuthorized(req("Bearer nope"), now)).toBe(false);
  });
  it("worker hour token matches server token (WebCrypto vs node)", async () => {
    expect(await webCryptoToken("svc", now)).toBe(internalCronToken("svc", now));
  });
  it("accepts current and previous hour token only", () => {
    env.value = { SUPABASE_SERVICE_ROLE_KEY: "svc" };
    expect(isCronAuthorized(req(`Bearer ${internalCronToken("svc", now)}`), now)).toBe(true);
    expect(isCronAuthorized(req(`Bearer ${internalCronToken("svc", new Date("2026-12-03T09:59:00Z"))}`), now)).toBe(true);
    expect(isCronAuthorized(req(`Bearer ${internalCronToken("svc", new Date("2026-12-03T08:00:00Z"))}`), now)).toBe(false);
    expect(isCronAuthorized(req(), now)).toBe(false);
  });
  it("rejects everything when nothing is configured", () => {
    expect(isCronAuthorized(req("Bearer "), now)).toBe(false);
  });
});
