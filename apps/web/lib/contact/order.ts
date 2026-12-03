/**
 * 联系渠道的排序与链接规则（手册 10.7、A8；负责人 2026-12-03 增加邮箱、Facebook、Instagram）。
 *
 * 默认顺序按数据库 sort。突出规则：中文页面微信置顶；越南 Zalo 置顶；印尼 WhatsApp 置顶。
 * 站内网页对话不是 contact_channels 的一行，而是联系面板里固定的第一项（见 ContactLauncher）。
 *
 * 纯函数，不读环境与数据库，便于单测。
 */
export type ChannelKey =
  | "webchat"
  | "whatsapp"
  | "messenger"
  | "zalo"
  | "wechat"
  | "email"
  | "facebook"
  | "instagram"
  | "line"
  | "telegram";

export const EXTERNAL_CHANNELS: readonly ChannelKey[] = [
  "whatsapp",
  "zalo",
  "wechat",
  "email",
  "facebook",
  "instagram",
  "messenger",
  "line",
  "telegram",
];

export type ContactChannel = { channel: ChannelKey; value: string };

/** 按国家与语言决定要突出的渠道；无匹配时返回 null。 */
export function primaryChannel(country: string | undefined, locale: string): ChannelKey | null {
  if (locale === "zh") return "wechat";
  if (country === "VN") return "zalo";
  if (country === "ID") return "whatsapp";
  return null;
}

/**
 * 占位值识别（A8 生产事故防护）：带占位标记的值、空值一律不展示。
 * 真实值填进 contact_channels 后自动恢复显示，不需要改代码。
 */
const PLACEHOLDER = /todo|placeholder|example\.(com|org|net)|changeme|your[-_]?(number|link|id)|xxx/i;
const EMAIL = /^(mailto:)?[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const PHONE = /^\+?[\d\s-]{6,20}$/;

/**
 * 把后台填写的值变成可点击的链接；无法识别时返回 null。
 *   - 邮箱：填邮箱地址或 mailto: 都可以
 *   - WhatsApp：填 https://wa.me/... 或直接填手机号（自动转 wa.me）
 *   - Zalo：填 https://zalo.me/... 或手机号（自动转 zalo.me）
 *   - 微信：二维码图片（后台上传）或微信号，由面板单独展示，不生成链接
 *   - 其余：必须是 http(s) 链接
 */
export function channelHref(c: ContactChannel): string | null {
  const v = c.value.trim();
  if (!v || PLACEHOLDER.test(v)) return null;
  if (c.channel === "wechat" || c.channel === "webchat") return null;
  if (c.channel === "email") return EMAIL.test(v) ? (v.toLowerCase().startsWith("mailto:") ? v : `mailto:${v}`) : null;
  if (/^https?:\/\//i.test(v)) return v;
  if (PHONE.test(v)) {
    const digits = v.replace(/[^\d]/g, "");
    if (c.channel === "whatsapp") return `https://wa.me/${digits}`;
    if (c.channel === "zalo") return `https://zalo.me/${digits}`;
    if (c.channel === "telegram") return null;
  }
  return null;
}

/** 微信的值是二维码图片（路径或 URL）还是微信号 */
export function isImageValue(v: string): boolean {
  return /^(https?:\/\/|\/)/i.test(v.trim()) || /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(v.trim());
}

export function isUsableChannel(c: ContactChannel): boolean {
  const v = c.value.trim();
  if (!v) return false;
  if (PLACEHOLDER.test(v)) return false;
  if (c.channel === "webchat") return false;
  if (c.channel === "wechat") return true;
  return channelHref(c) !== null;
}

/**
 * 生成最终展示顺序：把主渠道提到最前，保持其余相对顺序（稳定排序）。
 * 占位值与无法识别的值先被过滤；webchat 行一律不展示（站内对话是面板固定入口）。
 */
export function orderChannels(channels: ContactChannel[], opts: { country?: string; locale: string }): ContactChannel[] {
  const others = channels.filter((c) => isUsableChannel(c));
  const primary = primaryChannel(opts.country, opts.locale);
  return primary ? [...others].sort((a, b) => Number(b.channel === primary) - Number(a.channel === primary)) : others;
}
