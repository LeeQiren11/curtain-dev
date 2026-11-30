import { describe, expect, it } from "vitest";
import { isUsableChannel, orderChannels, primaryChannel, type ContactChannel } from "@/lib/contact/order";

const VN: ContactChannel[] = [
  { channel: "zalo", value: "https://zalo.me/x" },
  { channel: "whatsapp", value: "https://wa.me/x" },
  { channel: "messenger", value: "https://m.me/x" },
  { channel: "wechat", value: "qr.png" },
];

const ID: ContactChannel[] = [
  { channel: "messenger", value: "https://m.me/x" },
  { channel: "whatsapp", value: "https://wa.me/x" },
  { channel: "zalo", value: "https://zalo.me/x" },
];

describe("悬浮联系渠道排序（10.7、A8）", () => {
  it("网页聊天恒在首位", () => {
    expect(orderChannels(VN, { country: "VN", locale: "en" })[0]?.channel).toBe("webchat");
    expect(orderChannels([], { locale: "zh" })[0]?.channel).toBe("webchat");
  });

  it("中文页面置顶微信", () => {
    expect(orderChannels(VN, { country: "VN", locale: "zh" })[1]?.channel).toBe("wechat");
  });

  it("越南置顶 Zalo，印尼置顶 WhatsApp", () => {
    expect(orderChannels(VN, { country: "VN", locale: "en" })[1]?.channel).toBe("zalo");
    expect(orderChannels(ID, { country: "ID", locale: "en" })[1]?.channel).toBe("whatsapp");
  });

  it("无匹配国家时保持数据库顺序", () => {
    expect(orderChannels(VN, { country: "TH", locale: "en" }).map((c) => c.channel)).toEqual([
      "webchat",
      "zalo",
      "whatsapp",
      "messenger",
      "wechat",
    ]);
  });

  it("传入的 webchat 会被去重，不出现两个按钮", () => {
    const withWebchat: ContactChannel[] = [{ channel: "webchat", value: "" }, ...VN];
    const out = orderChannels(withWebchat, { country: "VN", locale: "en" });
    expect(out.filter((c) => c.channel === "webchat")).toHaveLength(1);
    expect(out).toHaveLength(VN.length + 1);
  });

  it("primaryChannel 的国家与语言优先级", () => {
    expect(primaryChannel("VN", "zh")).toBe("wechat");
    expect(primaryChannel("VN", "en")).toBe("zalo");
    expect(primaryChannel("ID", "en")).toBe("whatsapp");
    expect(primaryChannel("TH", "en")).toBeNull();
    expect(primaryChannel(undefined, "en")).toBeNull();
  });

  it("占位值与非链接值被过滤（A8 生产事故防护）", () => {
    const dirty: ContactChannel[] = [
      { channel: "whatsapp", value: "https://wa.me/TODO" },
      { channel: "messenger", value: "https://m.me/TODO" },
      { channel: "zalo", value: "https://zalo.me/TODO" },
      { channel: "wechat", value: "TODO-wechat-qr.png" },
      { channel: "whatsapp", value: "not-a-url" },
      { channel: "zalo", value: "  " },
    ];
    expect(orderChannels(dirty, { country: "VN", locale: "zh" }).map((c) => c.channel)).toEqual(["webchat"]);
  });

  it("真实值仍正常展示", () => {
    const real: ContactChannel[] = [
      { channel: "zalo", value: "https://zalo.me/84900000000" },
      { channel: "wechat", value: "/images/wechat-qr.png" },
    ];
    expect(orderChannels(real, { country: "VN", locale: "en" }).map((c) => c.channel)).toEqual(["webchat", "zalo", "wechat"]);
  });

  it("isUsableChannel 的边界", () => {
    expect(isUsableChannel({ channel: "whatsapp", value: "https://wa.me/84900000000" })).toBe(true);
    expect(isUsableChannel({ channel: "whatsapp", value: "https://wa.me/placeholder" })).toBe(false);
    expect(isUsableChannel({ channel: "wechat", value: "/images/qr.png" })).toBe(true);
    expect(isUsableChannel({ channel: "wechat", value: "" })).toBe(false);
    expect(isUsableChannel({ channel: "zalo", value: "zalo.me/abc" })).toBe(false);
  });
});
