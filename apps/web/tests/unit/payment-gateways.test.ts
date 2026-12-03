import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { methodFeeUsd, toMinorUnits, fromMinorUnits } from "@/lib/payments/catalog";
import { hmacSha256Hex, rsaSign, rsaVerify } from "@/lib/payments/gateways/crypto";
import { stripeGateway } from "@/lib/payments/gateways/stripe";
import { momoGateway } from "@/lib/payments/gateways/momo";
import { zalopayGateway } from "@/lib/payments/gateways/zalopay";
import { xenditGateway } from "@/lib/payments/gateways/xendit";
import { availableMethods, isConfigured } from "@/lib/payments/gateways";
import type { GatewayConfig } from "@/lib/payments/gateways/types";

const sid = "11111111-2222-4333-8444-555555555555";

function cfg(p: Partial<GatewayConfig> & Pick<GatewayConfig, "provider">): GatewayConfig {
  return { enabled: true, mode: "test", methods: [], countries: [], chargeCurrency: "local", publicConfig: {}, secrets: {}, sort: 0, ...p };
}

describe("fees and units", () => {
  it("computes percent + fixed fee", () => {
    expect(methodFeeUsd(100, 0.03, 0.3)).toBe(3.3);
    expect(methodFeeUsd(100, 0, 0)).toBe(0);
  });
  it("handles zero-decimal currencies", () => {
    expect(toMinorUnits(120000, "VND")).toBe(120000);
    expect(toMinorUnits(12.34, "USD")).toBe(1234);
    expect(fromMinorUnits(1234, "usd")).toBe(12.34);
  });
});

describe("method resolution", () => {
  const stripe = cfg({ provider: "stripe", methods: ["card", "alipay"], secrets: { secret_key: "k", webhook_secret: "w" }, sort: 1 });
  const momoNoKeys = cfg({ provider: "momo", methods: ["momo"], publicConfig: { partner_code: "P" }, sort: 2 });
  const momo = cfg({ provider: "momo", methods: ["momo"], publicConfig: { partner_code: "P" }, secrets: { access_key: "a", secret_key: "s" }, sort: 2 });
  it("needs every key to count as configured", () => {
    expect(isConfigured(stripe)).toBe(true);
    expect(isConfigured(momoNoKeys)).toBe(false);
  });
  it("shows only configured, enabled methods for the country", () => {
    expect([...availableMethods([stripe, momoNoKeys], "VN").keys()]).toEqual(["card", "alipay"]);
    expect([...availableMethods([stripe, momo], "VN").keys()]).toContain("momo");
    expect([...availableMethods([stripe, momo], "ID").keys()]).not.toContain("momo");
    expect(availableMethods([{ ...stripe, enabled: false }], "VN").size).toBe(0);
    expect(availableMethods([{ ...stripe, countries: ["ID"] }], "VN").size).toBe(0);
  });
});

describe("stripe webhook", () => {
  const c = cfg({ provider: "stripe", secrets: { secret_key: "k", webhook_secret: "whsec_test" } });
  const body = JSON.stringify({ type: "checkout.session.completed", data: { object: {
    id: "cs_1", client_reference_id: sid, payment_status: "paid", amount_total: 12345, currency: "usd", payment_intent: "pi_1" } } });
  it("accepts a valid signature", async () => {
    const t = Math.floor(Date.now() / 1000);
    const sig = await hmacSha256Hex("whsec_test", `${t}.${body}`);
    const evt = await stripeGateway.parseWebhook(c, { body, headers: new Headers({ "stripe-signature": `t=${t},v1=${sig}` }), path: "/" });
    expect(evt).toMatchObject({ kind: "succeeded", sessionId: sid, amount: 123.45, currency: "USD", providerRef: "pi_1" });
  });
  it("rejects a bad signature", async () => {
    const t = Math.floor(Date.now() / 1000);
    await expect(stripeGateway.parseWebhook(c, { body, headers: new Headers({ "stripe-signature": `t=${t},v1=bad` }), path: "/" }))
      .rejects.toThrow("signature_invalid");
  });
});

describe("momo IPN", () => {
  const c = cfg({ provider: "momo", publicConfig: { partner_code: "MOMO" }, secrets: { access_key: "ak", secret_key: "sk" } });
  it("verifies the HMAC signature", async () => {
    const b: Record<string, string | number> = { partnerCode: "MOMO", orderId: sid, requestId: sid, amount: 150000, orderInfo: "x",
      orderType: "momo_wallet", transId: 999, resultCode: 0, message: "ok", payType: "qr", responseTime: 1, extraData: "" };
    const raw = `accessKey=ak&amount=150000&extraData=&message=ok&orderId=${sid}&orderInfo=x&orderType=momo_wallet&partnerCode=MOMO&payType=qr&requestId=${sid}&responseTime=1&resultCode=0&transId=999`;
    b.signature = await hmacSha256Hex("sk", raw);
    const evt = await momoGateway.parseWebhook(c, { body: JSON.stringify(b), headers: new Headers(), path: "/" });
    expect(evt).toMatchObject({ kind: "succeeded", sessionId: sid, amount: 150000, currency: "VND", providerRef: "999" });
    b.amount = 1;
    await expect(momoGateway.parseWebhook(c, { body: JSON.stringify(b), headers: new Headers(), path: "/" })).rejects.toThrow("signature_invalid");
  });
});

describe("zalopay callback", () => {
  const c = cfg({ provider: "zalopay", publicConfig: { app_id: "2553" }, secrets: { key1: "k1", key2: "k2" } });
  it("verifies mac with key2", async () => {
    const data = JSON.stringify({ app_id: 2553, app_trans_id: "261203_x", amount: 50000, zp_trans_id: 77, embed_data: JSON.stringify({ session_id: sid }) });
    const body = JSON.stringify({ data, mac: await hmacSha256Hex("k2", data), type: 1 });
    const evt = await zalopayGateway.parseWebhook(c, { body, headers: new Headers(), path: "/" });
    expect(evt).toMatchObject({ kind: "succeeded", sessionId: sid, amount: 50000, providerRef: "77" });
    const bad = JSON.stringify({ data, mac: await hmacSha256Hex("k1", data) });
    await expect(zalopayGateway.parseWebhook(c, { body: bad, headers: new Headers(), path: "/" })).rejects.toThrow("signature_invalid");
  });
});

describe("xendit callback", () => {
  const c = cfg({ provider: "xendit", secrets: { secret_key: "s", callback_token: "tok" } });
  const body = JSON.stringify({ id: "inv_1", external_id: sid, status: "PAID", paid_amount: 250000, currency: "IDR", payment_id: "py_1" });
  it("checks the callback token", async () => {
    const evt = await xenditGateway.parseWebhook(c, { body, headers: new Headers({ "x-callback-token": "tok" }), path: "/" });
    expect(evt).toMatchObject({ kind: "succeeded", sessionId: sid, amount: 250000, currency: "IDR" });
    await expect(xenditGateway.parseWebhook(c, { body, headers: new Headers({ "x-callback-token": "nope" }), path: "/" })).rejects.toThrow("signature_invalid");
  });
});

describe("rsa helpers (antom)", () => {
  it("signs and verifies", async () => {
    const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const b64 = (buf: ArrayBuffer) => Buffer.from(buf).toString("base64");
    const priv = b64(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
    const pub = `-----BEGIN PUBLIC KEY-----\n${b64(await crypto.subtle.exportKey("spki", kp.publicKey))}\n-----END PUBLIC KEY-----`;
    const sig = await rsaSign(priv, "POST /x\nid.1.{}");
    expect(await rsaVerify(pub, "POST /x\nid.1.{}", sig)).toBe(true);
    expect(await rsaVerify(pub, "POST /x\nid.1.{changed}", sig)).toBe(false);
  });
});

describe("antom", () => {
  it("verifies a signed payment notification and ignores pending", async () => {
    const { antomGateway } = await import("@/lib/payments/gateways/antom");
    const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
    const b64 = (buf: ArrayBuffer) => Buffer.from(buf).toString("base64");
    const antomPriv = b64(await crypto.subtle.exportKey("pkcs8", kp.privateKey));
    const antomPub = b64(await crypto.subtle.exportKey("spki", kp.publicKey));
    const c = cfg({ provider: "antom", publicConfig: { client_id: "SANDBOX_X", antom_public_key: antomPub }, secrets: { private_key: "unused" } });
    const path = "/api/webhooks/gateway/antom";
    const send = async (body: string) => {
      const sig = encodeURIComponent(await rsaSign(antomPriv, `POST ${path}\nSANDBOX_X.1700000000000.${body}`));
      return new Headers({ "client-id": "SANDBOX_X", "request-time": "1700000000000", signature: `algorithm=RSA256, keyVersion=1, signature=${sig}` });
    };
    const body = JSON.stringify({ notifyType: "PAYMENT_RESULT", result: { resultStatus: "S" }, paymentRequestId: sid, paymentId: "p1", paymentAmount: { currency: "USD", value: "12345" } });
    const evt = await antomGateway.parseWebhook(c, { body, headers: await send(body), path });
    expect(evt).toMatchObject({ kind: "succeeded", sessionId: sid, amount: 123.45, currency: "USD", providerRef: "p1" });
    const pending = JSON.stringify({ notifyType: "PAYMENT_PENDING", result: { resultStatus: "S" }, paymentRequestId: sid });
    expect((await antomGateway.parseWebhook(c, { body: pending, headers: await send(pending), path })).kind).toBe("ignored");
    await expect(antomGateway.parseWebhook(c, { body: body.replace("12345", "1"), headers: await send(body), path })).rejects.toThrow("signature_invalid");
  });
});
