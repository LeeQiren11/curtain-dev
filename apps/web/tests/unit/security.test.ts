import { describe, expect, it } from "vitest";
import { hmacSha256Hex, verifyHexSignature } from "@/lib/security/hmac";
import { checkUpload, sha256Hex } from "@/lib/security/upload";
import { parseErrorCode } from "@/lib/rpc";
import { rateLimit } from "@/lib/security/rate-limit";
import { clientIpFromHeaders } from "@/lib/security/client-ip";

describe("签名校验（14.4）", () => {
  it("正确签名通过，错误签名或缺失密钥失败", () => {
    const sig = hmacSha256Hex("s3cret", "body");
    expect(verifyHexSignature("s3cret", "body", sig)).toBe(true);
    expect(verifyHexSignature("s3cret", "body", `sha256=${sig}`)).toBe(true);
    expect(verifyHexSignature("s3cret", "body2", sig)).toBe(false);
    expect(verifyHexSignature(undefined, "body", sig)).toBe(false);
  });
});

describe("上传校验（14.4）", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  it("按文件头识别类型，拒绝伪装与非白名单类型", () => {
    expect(checkUpload(png, "image/png")).toMatchObject({ ok: true, ext: "png" });
    expect(checkUpload(png, "image/jpeg")).toMatchObject({ ok: false, code: "upload_type_mismatch" });
    expect(checkUpload(new TextEncoder().encode("<svg/>"), "image/svg+xml")).toMatchObject({ ok: false });
    expect(checkUpload(new Uint8Array(11 * 1024 * 1024), "image/png")).toMatchObject({ ok: false, code: "upload_too_large" });
  });
  it("同一文件哈希稳定（proof_hash 防重复）", () => {
    expect(sha256Hex(png)).toBe(sha256Hex(png.slice()));
  });
});

describe("RPC 错误码解析", () => {
  it("取出 raise exception 的错误码", () => {
    expect(parseErrorCode("refund_flow_required")).toBe("refund_flow_required");
    expect(parseErrorCode("sku_cost_missing: sku 123 has no row")).toBe("sku_cost_missing");
    expect(parseErrorCode("ERROR something odd")).toBe("unknown_error");
  });
});

describe("频率限制", () => {
  it("窗口内超额被拒绝", () => {
    const key = `t:${Math.random()}`;
    expect([1, 2, 3].map(() => rateLimit(key, 2, 1000))).toEqual([true, true, false]);
  });
});

describe("客户端 IP（14.4）", () => {
  it("只信任 cf-connecting-ip，不采用可伪造的 x-forwarded-for", () => {
    const h = (m: Record<string, string>) => (n: string) => m[n.toLowerCase()] ?? null;
    expect(clientIpFromHeaders(h({ "cf-connecting-ip": "203.0.113.7", "x-forwarded-for": "1.2.3.4" }))).toBe("203.0.113.7");
    expect(clientIpFromHeaders(h({ "x-forwarded-for": "1.2.3.4" }))).toBe("unknown");
    expect(clientIpFromHeaders(h({}))).toBe("unknown");
  });
});
