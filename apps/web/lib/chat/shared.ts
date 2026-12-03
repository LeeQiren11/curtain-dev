/** 网页对话前后端共用的类型与限制（纯数据，可在客户端引用） */
import type { HoursStatus } from "./hours";
export type ChatSender = "visitor" | "agent" | "system" | "bot";

export type ChatMessage = {
  id: number;
  sender: ChatSender;
  body: string | null;
  image: string | null; // 签名链接，1 小时有效
  created_at: string;
};

export type ChatState = {
  conversationId: string | null;
  status: "open" | "closed" | null;
  messages: ChatMessage[];
  /** 人工客服是否在上班（中国时间），以及下次上班时间 */
  hours?: HoursStatus;
};

export const CHAT_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
export const CHAT_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const CHAT_BODY_MAX = 2000;
/** 每个访客每分钟最多发送的消息数（防刷） */
export const CHAT_RATE_PER_MINUTE = 15;

export function isChatImageType(t: string): boolean {
  return (CHAT_IMAGE_TYPES as readonly string[]).includes(t);
}
