import { NextResponse, type NextRequest } from "next/server";
import { getSession } from "@/lib/auth/session";
import { isServiceCountry, resolveVisitorCountry } from "@/lib/contact/channels";
import { isLocale } from "@/lib/i18n/config";
import {
  VISITOR_COOKIE,
  chatAdmin,
  hashToken,
  isValidToken,
  newVisitorToken,
  uploadChatImage,
  withSignedImages,
} from "@/lib/chat/server";
import { CHAT_BODY_MAX, CHAT_RATE_PER_MINUTE, type ChatState } from "@/lib/chat/shared";
import { runBot } from "@/lib/bot/server";
import { hoursStatus } from "@/lib/chat/hours";
import { loadBusinessHours } from "@/lib/chat/hours-server";
import { clientIpFromHeaders } from "@/lib/security/client-ip";
import { serverEnv } from "@/lib/env.server";

/**
 * 访客侧网页对话接口（不需要登录）。
 *   GET  ?after=<消息id>   读取会话与新消息（访客面板打开时每 3 秒轮询一次）
 *   POST multipart         发送文字和/或图片；第一次发送时创建会话并按国家分配客服
 * 访客身份 = httpOnly Cookie 里的随机令牌；数据库只存它的 sha256。
 * 这里用 service_role 读写，但每个查询都限定在“令牌对应的这一个会话”里。
 */
export const dynamic = "force-dynamic";

const MSG_COLS = "id, sender, body, image_path, created_at";

/** 同一 IP 一小时内最多新开几个对话（防止脚本刷客服收件箱，迁移 0025） */
const NEW_CONVERSATIONS_PER_IP_HOUR = 8;

/** 访客 IP 的加盐哈希：只用于限流计数，数据库不存明文 IP */
async function ipHash(req: NextRequest): Promise<string | null> {
  const ip = clientIpFromHeaders((n) => req.headers.get(n));
  if (ip === "unknown") return null;
  return hashToken(`chat-ip:${ip}:${(serverEnv().SUPABASE_SERVICE_ROLE_KEY ?? "").slice(-16)}`);
}

function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "cache-control": "no-store" } });
}

async function findConversation(admin: NonNullable<ReturnType<typeof chatAdmin>>, token: string | undefined) {
  if (!isValidToken(token)) return null;
  const { data } = await admin
    .from("chat_conversations")
    .select("id, status, bot_active, locale")
    .eq("visitor_token_hash", await hashToken(token))
    .maybeSingle();
  return data;
}

async function stateFor(admin: NonNullable<ReturnType<typeof chatAdmin>>, conv: { id: string; status: string } | null, after: number): Promise<ChatState> {
  const hours = hoursStatus(await loadBusinessHours());
  if (!conv) return { conversationId: null, status: null, messages: [], hours };
  const { data } = await admin
    .from("chat_messages")
    .select(MSG_COLS)
    .eq("conversation_id", conv.id)
    .gt("id", after)
    .order("id")
    .limit(200);
  return {
    conversationId: conv.id,
    status: conv.status === "closed" ? "closed" : "open",
    messages: await withSignedImages(admin, data ?? []),
    hours,
  };
}

export async function GET(req: NextRequest) {
  const admin = chatAdmin();
  if (!admin) return json({ error: "chat_unavailable" }, 503);
  const after = Number.parseInt(req.nextUrl.searchParams.get("after") ?? "0", 10) || 0;
  const conv = await findConversation(admin, req.cookies.get(VISITOR_COOKIE)?.value);
  if (conv) {
    await admin.from("chat_conversations").update({ visitor_read_at: new Date().toISOString() }).eq("id", conv.id);
  }
  return json(await stateFor(admin, conv, after));
}

export async function POST(req: NextRequest) {
  const admin = chatAdmin();
  if (!admin) return json({ error: "chat_unavailable" }, 503);

  let fd: FormData;
  try {
    fd = await req.formData();
  } catch {
    return json({ error: "invalid_input" }, 400);
  }
  const body = String(fd.get("body") ?? "").trim().slice(0, CHAT_BODY_MAX);
  const image = fd.get("image");
  const file = image instanceof File && image.size > 0 ? image : null;
  if (!body && !file) return json({ error: "message_empty" }, 400);
  const after = Number.parseInt(String(fd.get("after") ?? "0"), 10) || 0;

  let token = req.cookies.get(VISITOR_COOKIE)?.value;
  let conv = await findConversation(admin, token);
  let setCookie = false;

  if (!conv) {
    const formCountry = String(fd.get("country") ?? "").toUpperCase();
    const country = isServiceCountry(formCountry) ? formCountry : await resolveVisitorCountry();
    const locale = String(fd.get("locale") ?? "");
    const session = await getSession();
    const name = String(fd.get("name") ?? "").trim().slice(0, 80) || (session?.email ?? null);
    const contact = String(fd.get("contact") ?? "").trim().slice(0, 120) || null;
    const page = String(fd.get("page") ?? "").slice(0, 500) || null;
    const ipKey = await ipHash(req);
    if (ipKey) {
      const { count, error: countError } = await admin
        .from("chat_conversations")
        .select("id", { count: "exact", head: true })
        .eq("visitor_ip_hash", ipKey)
        .gte("created_at", new Date(Date.now() - 3600_000).toISOString());
      // 0025 未执行时该列不存在，查询报错就跳过限流，不影响聊天
      if (!countError && (count ?? 0) >= NEW_CONVERSATIONS_PER_IP_HOUR) return json({ error: "too_many_messages" }, 429);
    }
    let assigned: string | null = null;
    if (country) {
      const { data } = await admin.rpc("fn_chat_pick_agent", { p_country: country });
      assigned = typeof data === "string" ? data : null;
    }
    token = newVisitorToken();
    const row = {
      visitor_token_hash: await hashToken(token),
      customer_id: session?.role === "customer" ? session.userId : null,
      visitor_name: name,
      visitor_contact: contact,
      country_code: country,
      locale: isLocale(locale) ? locale : null,
      page_url: page,
      assigned_to: assigned,
    };
    const insert = (values: typeof row & { visitor_ip_hash?: string | null }) =>
      admin.from("chat_conversations").insert(values).select("id, status, bot_active, locale").single();
    let { data, error } = await insert(ipKey ? { ...row, visitor_ip_hash: ipKey } : row);
    // 0025 未执行（没有 visitor_ip_hash 列）时不带该列重试
    if (error && ipKey && /visitor_ip_hash/.test(error.message)) ({ data, error } = await insert(row));
    if (error || !data) return json({ error: "send_failed" }, 500);
    conv = data;
    setCookie = true;
  } else {
    const since = new Date(Date.now() - 60_000).toISOString();
    const { count } = await admin
      .from("chat_messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conv.id)
      .eq("sender", "visitor")
      .gte("created_at", since);
    if ((count ?? 0) >= CHAT_RATE_PER_MINUTE) return json({ error: "too_many_messages" }, 429);
  }

  let imagePath: string | null = null;
  if (file) {
    try {
      imagePath = await uploadChatImage(admin, conv.id, file);
    } catch (e) {
      const code = e instanceof Error ? e.message : "upload_failed";
      return json({ error: code }, 400);
    }
  }

  const now = new Date().toISOString();
  const { error } = await admin
    .from("chat_messages")
    .insert({ conversation_id: conv.id, sender: "visitor", body: body || null, image_path: imagePath });
  if (error) return json({ error: "send_failed" }, 500);
  await admin
    .from("chat_conversations")
    .update({ last_message_at: now, last_visitor_message_at: now, visitor_read_at: now, status: "open" })
    .eq("id", conv.id);

  // 机器人接待中：按知识库自动回复，答不了或访客要人工时转人工
  const reqLocale = String(fd.get("locale") ?? "");
  await runBot(admin, conv, body, isLocale(reqLocale) ? reqLocale : conv.locale ?? "en", !!imagePath);

  const res = json(await stateFor(admin, { id: conv.id, status: "open" }, after));
  if (setCookie && token) {
    res.cookies.set(VISITOR_COOKIE, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 180 * 24 * 3600,
    });
  }
  return res;
}
