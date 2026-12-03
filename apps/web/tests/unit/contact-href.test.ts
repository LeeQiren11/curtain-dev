import { describe, expect, it } from "vitest";
import { channelHref, isImageValue, isUsableChannel, orderChannels } from "@/lib/contact/order";

describe("联系渠道链接（2026-12-03 新增邮箱、Facebook、Instagram）", () => {
  it("邮箱：地址或 mailto 都转成 mailto 链接", () => {
    expect(channelHref({ channel: "email", value: "cs@veluno.com" })).toBe("mailto:cs@veluno.com");
    expect(channelHref({ channel: "email", value: "mailto:cs@veluno.com" })).toBe("mailto:cs@veluno.com");
    expect(channelHref({ channel: "email", value: "not an email" })).toBeNull();
  });

  it("WhatsApp、Zalo 可直接填手机号", () => {
    expect(channelHref({ channel: "whatsapp", value: "+84 901-234-567" })).toBe("https://wa.me/84901234567");
    expect(channelHref({ channel: "zalo", value: "0901234567" })).toBe("https://zalo.me/0901234567");
  });

  it("Facebook、Instagram 必须是链接", () => {
    expect(channelHref({ channel: "facebook", value: "https://facebook.com/veluno" })).toBe("https://facebook.com/veluno");
    expect(isUsableChannel({ channel: "instagram", value: "veluno" })).toBe(false);
  });

  it("微信：二维码图片或微信号都可用，但不生成链接", () => {
    expect(isUsableChannel({ channel: "wechat", value: "veluno_cs" })).toBe(true);
    expect(channelHref({ channel: "wechat", value: "veluno_cs" })).toBeNull();
    expect(isImageValue("https://x.supabase.co/storage/v1/object/public/site-media/wechat/a.png")).toBe(true);
    expect(isImageValue("veluno_cs")).toBe(false);
  });

  it("占位值不展示", () => {
    expect(orderChannels([{ channel: "email", value: "todo@example.com" }], { locale: "en" })).toEqual([]);
  });
});
