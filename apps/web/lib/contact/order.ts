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
 * 生成最终展示顺序：webchat 恒在首位，其余把主渠道提到最前，保持原有相对顺序（稳定排序）。
 * 已存在的 webchat 渠道会被去重，避免重复按钮。
 */
export function orderChannels(channels: ContactChannel[], opts: { country?: string; locale: string }): ContactChannel[] {
  const others = channels.filter((c) => c.channel !== "webchat");
  const primary = primaryChannel(opts.country, opts.locale);
  const ordered = primary ? [...others].sort((a, b) => Number(b.channel === primary) - Number(a.channel === primary)) : others;
  return [{ channel: "webchat", value: "" }, ...ordered];
}
