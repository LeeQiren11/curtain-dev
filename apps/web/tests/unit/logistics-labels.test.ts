import { describe, expect, it } from "vitest";
import { createMockLabelProvider } from "@/lib/logistics/labels/providers/mock";
import { maskRecipient, type Recipient } from "@/lib/logistics/labels/types";

const recipient: Recipient = {
  name: "阮文安",
  phone: "0912345678",
  address: "12 Nguyễn Huệ, Quận 1",
  city: "Hồ Chí Minh",
};

const base = {
  bizId: "PAR-0001",
  carrier: "jtexpress" as const,
  recipient,
  sender: { name: "仓库", phone: "0280000000", address: "Kho Bình Tân", city: "Hồ Chí Minh" },
};

describe("mock 面单", () => {
  it("同一请求得到同一运单号（幂等，便于重试不重复取号）", async () => {
    const p = createMockLabelProvider();
    const a = await p.createLabel(base);
    const b = await p.createLabel(base);
    expect(a.trackingNo).toBe(b.trackingNo);
    expect(a.trackingNo.startsWith("MOCK")).toBe(true);
  });

  it("不同 bizId 或承运商得到不同运单号", async () => {
    const p = createMockLabelProvider();
    const a = await p.createLabel(base);
    const b = await p.createLabel({ ...base, bizId: "PAR-0002" });
    const c = await p.createLabel({ ...base, carrier: "sfexpress" });
    expect(a.trackingNo).not.toBe(b.trackingNo);
    expect(a.trackingNo).not.toBe(c.trackingNo);
  });

  it("privacy 标志透传到结果，便于界面区分是否脱敏", async () => {
    const p = createMockLabelProvider();
    expect((await p.createLabel({ ...base, privacy: true })).privacyApplied).toBe(true);
    expect((await p.createLabel({ ...base, privacy: false })).privacyApplied).toBe(false);
  });
});

describe("maskRecipient", () => {
  it("姓名保留首字，电话保留前三位与后四位", () => {
    const masked = maskRecipient(recipient);
    expect(masked.name).toBe("阮**");
    expect(masked.phone).toBe("091***5678");
    expect(masked.address).toBe(recipient.address);
  });

  it("短号码不越界", () => {
    expect(maskRecipient({ ...recipient, phone: "123" }).phone).toBe("****");
    expect(maskRecipient({ ...recipient, name: "李" }).name).toBe("李");
  });

  it("脱敏后不能还原出原值", () => {
    const masked = maskRecipient(recipient);
    expect(masked.phone).not.toBe(recipient.phone);
    expect(masked.phone).toContain("*");
  });
});
