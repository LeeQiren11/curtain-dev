import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { CHAT_IMAGE_MAX_BYTES, isChatImageType, type ChatMessage, type ChatSender } from "./shared";

export const CHAT_BUCKET = "chat-media";
export const VISITOR_COOKIE = "veluno_chat";
const SIGNED_TTL = 3600;

type Admin = ReturnType<typeof createAdminClient>;

/** 新的访客令牌：32 字节随机数（base64url），只放在访客浏览器的 httpOnly Cookie 里 */
export function newVisitorToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 数据库只存令牌的 sha256，库泄露也拿不到可用的令牌 */
export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isValidToken(v: string | undefined): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{40,64}$/.test(v);
}

/** 把消息行里的图片路径换成签名链接（私有桶） */
export async function withSignedImages(
  admin: Admin,
  rows: { id: number; sender: string; body: string | null; image_path: string | null; created_at: string }[],
): Promise<ChatMessage[]> {
  const paths = rows.map((r) => r.image_path).filter((p): p is string => !!p);
  const urls = new Map<string, string>();
  if (paths.length > 0) {
    const { data } = await admin.storage.from(CHAT_BUCKET).createSignedUrls(paths, SIGNED_TTL);
    for (const d of data ?? []) if (d.path && d.signedUrl) urls.set(d.path, d.signedUrl);
  }
  return rows.map((r) => ({
    id: r.id,
    sender: r.sender as ChatSender,
    body: r.body,
    image: r.image_path ? urls.get(r.image_path) ?? null : null,
    created_at: r.created_at,
  }));
}

/** 上传一张对话图片到私有桶，返回路径（形如 <会话id>/<随机>.png） */
export async function uploadChatImage(admin: Admin, conversationId: string, file: File): Promise<string> {
  if (!isChatImageType(file.type)) throw new Error("file_type_invalid");
  if (file.size > CHAT_IMAGE_MAX_BYTES) throw new Error("file_too_large");
  const ext = file.type.split("/")[1] === "jpeg" ? "jpg" : file.type.split("/")[1];
  const path = `${conversationId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await admin.storage.from(CHAT_BUCKET).upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw new Error("upload_failed");
  return path;
}

export function chatAdmin(): Admin | null {
  try {
    return createAdminClient();
  } catch {
    return null;
  }
}
