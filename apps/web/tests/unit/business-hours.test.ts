import { describe, expect, it } from "vitest";
import { DEFAULT_HOURS, hoursStatus, isOpenAt, nextOpenAt, normalizeRange, parseHours, weekdaysLabel } from "@/lib/chat/hours";
import { asTrLang } from "@/lib/chat/tr-lang";

// 中国时间 → UTC：减 8 小时
const cn = (s: string) => new Date(`${s}+08:00`);

describe("客服上班时间（中国时间）", () => {
  it("工作日 9:00–17:00 在上班，17:00 起下班", () => {
    expect(isOpenAt(DEFAULT_HOURS, cn("2026-12-03T08:59:00"))).toBe(false); // 周四
    expect(isOpenAt(DEFAULT_HOURS, cn("2026-12-03T09:00:00"))).toBe(true);
    expect(isOpenAt(DEFAULT_HOURS, cn("2026-12-03T16:59:00"))).toBe(true);
    expect(isOpenAt(DEFAULT_HOURS, cn("2026-12-03T17:00:00"))).toBe(false);
  });
  it("周五下班后，下次上班是周一 9:00", () => {
    expect(nextOpenAt(DEFAULT_HOURS, cn("2026-12-04T18:00:00"))?.toISOString()).toBe(cn("2026-12-07T09:00:00").toISOString());
  });
  it("早上 8 点问，下次上班是当天 9:00", () => {
    expect(nextOpenAt(DEFAULT_HOURS, cn("2026-12-03T08:00:00"))?.toISOString()).toBe(cn("2026-12-03T09:00:00").toISOString());
  });
  it("2027 春节放假 2/5–2/13，2/14（周日）调休上班", () => {
    expect(isOpenAt(DEFAULT_HOURS, cn("2027-02-08T10:00:00"))).toBe(false); // 周一但放假
    expect(isOpenAt(DEFAULT_HOURS, cn("2027-02-14T10:00:00"))).toBe(true); // 周日调休上班
    expect(nextOpenAt(DEFAULT_HOURS, cn("2027-02-04T18:00:00"))?.toISOString()).toBe(cn("2027-02-14T09:00:00").toISOString());
  });
  it("元旦 2027-01-01 休息", () => {
    expect(nextOpenAt(DEFAULT_HOURS, cn("2026-12-31T17:30:00"))?.toISOString()).toBe(cn("2027-01-04T09:00:00").toISOString());
  });
  it("上班中 nextOpen 为空", () => {
    expect(hoursStatus(DEFAULT_HOURS, cn("2026-12-03T10:00:00"))).toMatchObject({ online: true, nextOpen: null });
  });
  it("日期行规范化", () => {
    expect(normalizeRange("2027-2-5 ~ 2027-2-13")).toBe("2027-02-05~2027-02-13");
    expect(normalizeRange("2027/06/09")).toBe("2027-06-09");
    expect(normalizeRange("2027-02-30")).toBeNull();
    expect(normalizeRange("2027-02-13~2027-02-05")).toBeNull();
  });
  it("配置不合法时回退默认", () => {
    expect(parseHours(null)).toBe(DEFAULT_HOURS);
    expect(parseHours({ open: "18:00", close: "09:00" })).toBe(DEFAULT_HOURS);
    expect(parseHours({ open: "10:00", close: "18:00", weekdays: [1, 2, 3] }).open).toBe("10:00");
  });
  it("星期文字", () => {
    expect(weekdaysLabel([1, 2, 3, 4, 5], "zh", "至")).toBe("周一至周五");
  });
  it("翻译语言判断可在服务端调用（修复对话页报错）", () => {
    expect(asTrLang("vi")).toBe("vi");
    expect(asTrLang("fr")).toBeNull();
  });
});
