/**
 * 悬浮联系渠道的排序规则（手册 10.7、A8）。
 *
 * 默认顺序：网页聊天 → 其余按数据库 sort。
 * 突出规则：中文页面微信置顶；越南 Zalo 置顶；印尼 WhatsApp 置顶。
 * 网页聊天始终排在第一位，因为它是站内渠道，不依赖外部 App。
 *
 * 纯函数，不读环境与数据库，便于单测。
 */
export type ChannelKey = "webchat" | "whatsapp" | "messenger" | "zalo" | "wechat";

export type ContactChannel = { channel: ChannelKey; value: string };

/** 按国家与语言决定要突出的渠道；无匹配时返回 null。 */
export function primaryChannel(country: string | undefined, locale: string): ChannelKey | null {
  if (locale === "zh") return "wechat";
  if (country === "VN") return "zalo";
  if (country === "ID") return "whatsapp";
  return null;
}

/**
 * 占位值识别（A8 生产事故防护）。
 *
 * 种子数据里的渠道值是 `https://wa.me/TODO`、`TODO-wechat-qr.png` 这类占位串，
 * 且 enabled=true。上线后这些按钮会出现在公开页面上，点下去打开坏链接。
 * 因此展示前必须过滤：带占位标记的值、空值、非 http(s) 链接一律不展示。
 * 真实值填进 contact_channels 后自动恢复显示，不需要改代码。
 */
const PLACEHOLDER = /todo|placeholder|example\.(com|org|net)|changeme|your[-_]?(number|link|id)|xxx/i;

export function isUsableChannel(c: ContactChannel): boolean {
  const v = c.value.trim();
  if (!v) return false;
  if (PLACEHOLDER.test(v)) return false;
  // 微信是二维码图片（路径或 URL），其余是外链
  if (c.channel === "wechat") return true;
  return /^https?:\/\//i.test(v);
}


/**
 * 生成最终展示顺序：webchat 恒在首位，其余把主渠道提到最前，保持原有相对顺序（稳定排序）。
 * 已存在的 webchat 渠道会被去重，避免重复按钮；占位值与非链接值先被过滤掉。
 */
export function orderChannels(channels: ContactChannel[], opts: { country?: string; locale: string }): ContactChannel[] {
  const others = channels.filter((c) => c.channel !== "webchat" && isUsableChannel(c));
  const primary = primaryChannel(opts.country, opts.locale);
  const ordered = primary ? [...others].sort((a, b) => Number(b.channel === primary) - Number(a.channel === primary)) : others;
  return [{ channel: "webchat", value: "" }, ...ordered];
}
