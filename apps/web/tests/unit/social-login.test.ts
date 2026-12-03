import { describe, expect, it } from "vitest";
import {
  decodeFlow,
  encodeFlow,
  isPlaceholderEmail,
  isWeChatBrowser,
  normalizePhone,
  otpCode,
  pkceChallenge,
  placeholderEmail,
  safeNext,
  wechatAuthorizeUrl,
  zaloAuthorizeUrl,
} from "@/lib/auth/social/pure";

describe("社交登录纯函数（0020）", () => {
  it("safeNext 只接受站内相对路径", () => {
    expect(safeNext("/orders")).toBe("/orders");
    expect(safeNext("//evil.com")).toBeNull();
    expect(safeNext("https://evil.com")).toBeNull();
    expect(safeNext("/\\evil.com")).toBeNull();
    expect(safeNext(undefined)).toBeNull();
  });

  it("手机号必须带国家区号并规范为纯数字", () => {
    expect(normalizePhone("+84 90-123 4567")).toBe("84901234567");
    expect(normalizePhone("0084901234567")).toBe("84901234567");
    expect(normalizePhone("0901234567")).toBeNull();
    expect(normalizePhone("+12")).toBeNull();
    expect(normalizePhone("+84abc")).toBeNull();
  });

  it("PKCE S256 与 RFC 7636 示例一致", async () => {
    expect(await pkceChallenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
  });

  it("占位邮箱稳定且可识别", async () => {
    const a = await placeholderEmail("wechat", "u:abc");
    expect(a).toBe(await placeholderEmail("wechat", "u:abc"));
    expect(a).not.toBe(await placeholderEmail("zalo", "u:abc"));
    expect(isPlaceholderEmail(a)).toBe(true);
    expect(isPlaceholderEmail("someone@gmail.com")).toBe(false);
  });

  it("授权流程 Cookie 往返，篡改无效", () => {
    const f = { p: "zalo" as const, s: "st", v: "ver", n: "/orders", m: "signin" as const, l: "vi" };
    expect(decodeFlow(encodeFlow(f))).toEqual(f);
    expect(decodeFlow(encodeFlow({ ...f, n: "//evil" }))?.n).toBeNull();
    expect(decodeFlow("not-json")).toBeNull();
    expect(decodeFlow(encodeFlow({ ...f, p: "facebook" as never }))).toBeNull();
  });

  it("验证码为 6 位数字", () => {
    for (let i = 0; i < 50; i++) expect(otpCode()).toMatch(/^\d{6}$/);
  });

  it("授权地址带上必要参数", () => {
    const w = wechatAuthorizeUrl("web", "wx1", "https://velunofabrics.com/api/auth/social/wechat/callback", "s1");
    expect(w).toContain("open.weixin.qq.com/connect/qrconnect");
    expect(w).toContain("scope=snsapi_login");
    expect(w.endsWith("#wechat_redirect")).toBe(true);
    expect(wechatAuthorizeUrl("mp", "wx2", "https://x/cb", "s")).toContain("scope=snsapi_userinfo");
    const z = zaloAuthorizeUrl("123", "https://x/cb", "chal", "s2");
    expect(z).toContain("oauth.zaloapp.com/v4/permission");
    expect(z).toContain("code_challenge=chal");
    expect(isWeChatBrowser("Mozilla/5.0 MicroMessenger/8.0")).toBe(true);
    expect(isWeChatBrowser("Mozilla/5.0 Safari")).toBe(false);
  });
});
