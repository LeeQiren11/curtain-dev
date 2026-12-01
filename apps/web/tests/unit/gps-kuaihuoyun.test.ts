import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { khySign } from "@/lib/gps/providers/kuaihuoyun";

/**
 * 快货运签名：sign = Base64(HMAC-SHA1(报文体, secret))。
 * 用 Node 的 createHmac 作为独立实现做交叉验证——两边算法不同源，
 * 只有真正一致才算通过（避免自证）。
 */
describe("khySign", () => {
  it("与 Node 的 HMAC-SHA1 + Base64 结果一致", async () => {
    const secret = "638328d345a04f4f9aa8af6b0c79f536";
    const body = JSON.stringify({ name: "张三", phone: "13500000000" });
    const expected = createHmac("sha1", secret).update(body).digest("base64");
    await expect(khySign(body, secret)).resolves.toBe(expected);
  });

  it("空对象报文体（上传接口用 {} 签名）", async () => {
    const expected = createHmac("sha1", "s3cret").update("{}").digest("base64");
    await expect(khySign("{}", "s3cret")).resolves.toBe(expected);
  });

  it("中文报文体按 UTF-8 编码，不是 Latin-1", async () => {
    const body = "{\"city\":\"胡志明市\"}";
    const expected = createHmac("sha1", "k").update(Buffer.from(body, "utf8")).digest("base64");
    await expect(khySign(body, "k")).resolves.toBe(expected);
  });

  it("secret 不同则签名不同", async () => {
    const a = await khySign("x", "a");
    const b = await khySign("x", "b");
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
  });
});
