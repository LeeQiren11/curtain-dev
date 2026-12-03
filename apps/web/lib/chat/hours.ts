/**
 * 客服上班时间（纯函数，前后台都能用）。一律按中国时间（Asia/Shanghai，UTC+8，无夏令时）计算。
 * 配置存于 app_settings.cs_business_hours，后台“客服联系渠道”页可改；没有配置时用 DEFAULT_HOURS。
 *   holidays：休息日，每项为一天 "2027-02-05" 或一段 "2027-02-05~2027-02-13"
 *   workdays：调休上班日（即使是周末也上班），格式同上
 */
export type BusinessHours = {
  open: string; // "09:00"
  close: string; // "17:00"
  weekdays: number[]; // 1=周一 … 7=周日
  holidays: string[];
  workdays: string[];
};

export const HOURS_SETTING_KEY = "cs_business_hours";
export const HOURS_TZ = "Asia/Shanghai";
const OFFSET_MS = 8 * 3600_000;

/** 默认：周一至周五 9:00–17:00，按国务院办公厅 2026、2027 年节假日安排放假和调休 */
export const DEFAULT_HOURS: BusinessHours = {
  open: "09:00",
  close: "17:00",
  weekdays: [1, 2, 3, 4, 5],
  holidays: [
    "2026-01-01~2026-01-03", "2026-02-15~2026-02-23", "2026-04-04~2026-04-06", "2026-05-01~2026-05-05",
    "2026-06-19~2026-06-21", "2026-09-25~2026-09-27", "2026-10-01~2026-10-07",
    "2027-01-01~2027-01-03", "2027-02-05~2027-02-13", "2027-04-03~2027-04-05", "2027-05-01~2027-05-05",
    "2027-06-09", "2027-09-15", "2027-10-01~2027-10-07",
  ],
  workdays: [
    "2026-01-04", "2026-02-14", "2026-02-28", "2026-05-09", "2026-09-20", "2026-10-10",
    "2027-01-31", "2027-02-14", "2027-05-08", "2027-09-26", "2027-10-09",
  ],
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function validDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** 把一行 "2027-02-05" / "2027-02-05~2027-02-13"（也接受 "至"、"到"、" - "）规范化；无效返回 null */
export function normalizeRange(line: string): string | null {
  const parts = line.trim().replace(/[／/.]/g, "-").split(/\s*(?:~|～|至|到|—|–|\s-\s)\s*/).filter(Boolean);
  const pad = (s = "") => {
    const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return m ? `${m[1]}-${(m[2] ?? "").padStart(2, "0")}-${(m[3] ?? "").padStart(2, "0")}` : s;
  };
  if (parts.length === 1) {
    const a = pad(parts[0]);
    return validDate(a) ? a : null;
  }
  if (parts.length === 2) {
    const a = pad(parts[0]);
    const b = pad(parts[1]);
    if (!validDate(a) || !validDate(b) || b < a) return null;
    return a === b ? a : `${a}~${b}`;
  }
  return null;
}

function inRanges(ymd: string, ranges: string[]): boolean {
  for (const r of ranges) {
    const [a = "", b = a] = r.split("~");
    if (a && ymd >= a && ymd <= b) return true;
  }
  return false;
}

const toMin = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** 读入并校验配置；任何字段不合法都回退到默认值 */
export function parseHours(v: unknown): BusinessHours {
  if (!v || typeof v !== "object") return DEFAULT_HOURS;
  const o = v as Partial<Record<keyof BusinessHours, unknown>>;
  const open = typeof o.open === "string" && TIME_RE.test(o.open) ? o.open : DEFAULT_HOURS.open;
  const close = typeof o.close === "string" && TIME_RE.test(o.close) ? o.close : DEFAULT_HOURS.close;
  const list = (x: unknown, d: string[]) =>
    Array.isArray(x) ? x.map((s) => (typeof s === "string" ? normalizeRange(s) : null)).filter((s): s is string => !!s) : d;
  const weekdays = Array.isArray(o.weekdays)
    ? [...new Set(o.weekdays.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= 7))].sort()
    : DEFAULT_HOURS.weekdays;
  if (toMin(close) <= toMin(open)) return DEFAULT_HOURS;
  return { open, close, weekdays, holidays: list(o.holidays, DEFAULT_HOURS.holidays), workdays: list(o.workdays, DEFAULT_HOURS.workdays) };
}

/** 中国时间下的日期、星期（1–7）、当天分钟数 */
function china(at: Date) {
  const d = new Date(at.getTime() + OFFSET_MS);
  const ymd = d.toISOString().slice(0, 10);
  const dow = d.getUTCDay() || 7;
  return { ymd, dow, min: d.getUTCHours() * 60 + d.getUTCMinutes(), y: d.getUTCFullYear(), m: d.getUTCMonth(), day: d.getUTCDate() };
}

export function isWorkday(ymd: string, dow: number, h: BusinessHours): boolean {
  if (inRanges(ymd, h.workdays)) return true;
  if (inRanges(ymd, h.holidays)) return false;
  return h.weekdays.includes(dow);
}

export function isOpenAt(h: BusinessHours, at: Date = new Date()): boolean {
  const c = china(at);
  return isWorkday(c.ymd, c.dow, h) && c.min >= toMin(h.open) && c.min < toMin(h.close);
}

/** 下一次上班的时刻（现在在上班则返回 null；60 天内找不到也返回 null） */
export function nextOpenAt(h: BusinessHours, at: Date = new Date()): Date | null {
  if (isOpenAt(h, at)) return null;
  const c = china(at);
  const openMin = toMin(h.open);
  for (let i = 0; i <= 60; i++) {
    const dayStart = Date.UTC(c.y, c.m, c.day + i) - OFFSET_MS; // 中国时间当天 0 点
    const cc = china(new Date(dayStart));
    if (!isWorkday(cc.ymd, cc.dow, h)) continue;
    if (i === 0 && c.min >= openMin) continue;
    return new Date(dayStart + openMin * 60_000);
  }
  return null;
}

export type HoursStatus = { online: boolean; nextOpen: string | null; open: string; close: string; weekdays: number[] };

export function hoursStatus(h: BusinessHours, at: Date = new Date()): HoursStatus {
  const online = isOpenAt(h, at);
  return { online, nextOpen: online ? null : nextOpenAt(h, at)?.toISOString() ?? null, open: h.open, close: h.close, weekdays: h.weekdays };
}

/** “周一至周五” 这类星期文字：按界面语言，从 Intl 取星期名，连续的合并成一段 */
export function weekdaysLabel(days: number[], locale: string, sep: string): string {
  const name = (n: number) =>
    new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(Date.UTC(2024, 0, n))); // 2024-01-01 是周一
  const sorted = [...days].sort((a, b) => a - b);
  const groups: number[][] = [];
  for (const d of sorted) {
    const g = groups.at(-1);
    if (g && g.at(-1) === d - 1) g.push(d);
    else groups.push([d]);
  }
  return groups.map((g) => (g.length >= 3 ? `${name(g[0] ?? 1)}${sep}${name(g.at(-1) ?? 1)}` : g.map(name).join(", "))).join(", ");
}

/** 下次上班时间的显示文字（中国时间） */
export function formatChinaTime(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    timeZone: HOURS_TZ, month: "short", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(new Date(iso));
}
