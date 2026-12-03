import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { createAdminClient } from "@/lib/supabase/admin";
import {
  buildSystemPrompt,
  faqAnswer,
  matchFaq,
  parseModelReply,
  wantsHuman,
  type BotDecision,
  type FaqEntry,
} from "./engine";
import { formatChinaTime, nextOpenAt, weekdaysLabel } from "@/lib/chat/hours";
import { loadBusinessHours } from "@/lib/chat/hours-server";

type Admin = ReturnType<typeof createAdminClient>;
type AiBinding = { run: (model: string, input: unknown) => Promise<unknown> };

/**
 * 免费额度：Cloudflare Workers AI 每天有免费额度。这里给机器人设每日调用上限（默认 150 次），
 * 远低于免费额度，超过后当天改用关键词匹配，不会产生费用。可用环境变量 BOT_AI_DAILY_LIMIT 调整，设 0 关闭 AI。
 */
const DAILY_LIMIT = Number.parseInt(process.env.BOT_AI_DAILY_LIMIT ?? "150", 10);
const MODELS = [process.env.BOT_AI_MODEL || "@cf/qwen/qwen3-30b-a3b-fp8", "@cf/meta/llama-3.1-8b-instruct-fast"];
const AI_TIMEOUT_MS = 12_000;

/** 机器人固定话术（按访客语言） */
const TEXT = {
  humanHint: {
    zh: "如需人工客服，请回复“人工”。",
    en: "Need a person? Reply “human”.",
    vi: "Cần nhân viên tư vấn? Hãy trả lời “nhân viên”.",
    id: "Perlu agen manusia? Balas “manusia”.",
  },
  handoff: {
    zh: "好的，已为您转接人工客服，请稍候，客服会尽快回复您。如客服不在线，请留下电话、WhatsApp 或邮箱，方便我们联系您。",
    en: "Sure — I have passed you to our team. An agent will reply as soon as possible. If we are offline, please leave your phone, WhatsApp or email so we can reach you.",
    vi: "Vâng, tôi đã chuyển bạn đến nhân viên tư vấn. Chúng tôi sẽ trả lời sớm nhất. Nếu ngoài giờ, vui lòng để lại số điện thoại, WhatsApp hoặc email.",
    id: "Baik, Anda sudah kami teruskan ke tim kami. Agen akan membalas secepatnya. Jika kami offline, tinggalkan nomor telepon, WhatsApp, atau email Anda.",
  },
  /** 非上班时间转人工时追加；{next} 为下次上班时间（中国时间） */
  offline: {
    zh: "现在是非工作时间（客服上班时间：北京时间{days} {open}–{close}，周末和法定节假日休息）。人工客服将在 {next}（北京时间）上班后回复您。请留下电话、WhatsApp 或邮箱，方便我们联系您。期间智能助手仍可为您解答问题。",
    en: "We are currently outside business hours ({days} {open}–{close} China time, closed on weekends and Chinese public holidays). An agent will reply after we reopen at {next} (China time). Please leave your phone, WhatsApp or email so we can reach you. Meanwhile, the assistant can still answer your questions.",
    vi: "Hiện đang ngoài giờ làm việc ({days}, {open}–{close} giờ Trung Quốc; nghỉ cuối tuần và ngày lễ Trung Quốc). Nhân viên sẽ trả lời sau khi làm việc trở lại lúc {next} (giờ Trung Quốc). Vui lòng để lại số điện thoại, WhatsApp hoặc email. Trong lúc chờ, trợ lý vẫn có thể giải đáp câu hỏi của bạn.",
    id: "Saat ini di luar jam kerja ({days} {open}–{close} waktu Tiongkok; libur akhir pekan dan hari libur nasional Tiongkok). Agen akan membalas setelah kami buka kembali pada {next} (waktu Tiongkok). Tinggalkan nomor telepon, WhatsApp, atau email Anda. Sementara itu, asisten tetap dapat menjawab pertanyaan Anda.",
  },
  handoffShort: {
    zh: "好的，已为您转接人工客服。",
    en: "Sure — I have passed you to our team.",
    vi: "Vâng, tôi đã chuyển bạn đến nhân viên tư vấn.",
    id: "Baik, Anda sudah kami teruskan ke tim kami.",
  },
  image: {
    zh: "已收到您的图片，已转给人工客服查看，请稍候。",
    en: "Thanks for the photo — I have passed it to our team to take a look.",
    vi: "Đã nhận ảnh của bạn, nhân viên tư vấn sẽ xem và phản hồi.",
    id: "Foto Anda sudah kami terima dan diteruskan ke tim kami.",
  },
} as const;

function lang(locale: string) {
  return (["zh", "en", "vi", "id"].includes(locale) ? locale : "en") as "zh" | "en" | "vi" | "id";
}

function t(key: keyof typeof TEXT, locale: string): string {
  return TEXT[key][lang(locale)];
}

/** 转人工时的话术：上班时间照旧；下班时间说明何时上班 */
async function handoffText(reason: "asked" | "unknown" | "image", locale: string): Promise<string> {
  const base = t(reason === "image" ? "image" : "handoff", locale);
  try {
    const h = await loadBusinessHours();
    const next = nextOpenAt(h);
    if (!next) return base;
    const l = lang(locale);
    const loc = { zh: "zh-CN", en: "en-GB", vi: "vi-VN", id: "id-ID" }[l];
    const offline = t("offline", l).replace("{days}", weekdaysLabel(h.weekdays, loc, l === "zh" ? "至" : "–")).replace("{open}", h.open).replace("{close}", h.close).replace("{next}", formatChinaTime(next.toISOString(), loc));
    return `${reason === "image" ? base : t("handoffShort", l)}\n${offline}`;
  } catch {
    return base;
  }
}

async function getAi(): Promise<AiBinding | null> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    const ai = (env as unknown as { AI?: AiBinding }).AI;
    return ai && typeof ai.run === "function" ? ai : null;
  } catch {
    return null;
  }
}

let faqCache: { at: number; list: FaqEntry[] } | null = null;

export async function loadFaq(admin: Admin): Promise<FaqEntry[]> {
  if (faqCache && Date.now() - faqCache.at < 60_000) return faqCache.list;
  const { data } = await admin
    .from("cms_items")
    .select("id, title, body, meta")
    .eq("kind", "faq")
    .eq("is_active", true)
    .order("sort");
  const list: FaqEntry[] = (data ?? []).map((r) => {
    const meta = (r.meta ?? {}) as Record<string, unknown>;
    const kw = typeof meta.keywords === "string" ? meta.keywords : "";
    const q = (r.title ?? {}) as Record<string, string>;
    return {
      id: r.id,
      question: q,
      answer: (r.body ?? {}) as Record<string, string>,
      keywords: [...kw.split(/[,，、;；]/), ...Object.values(q)].map((s) => s.trim()).filter(Boolean),
    };
  });
  faqCache = { at: Date.now(), list };
  return list;
}

async function aiUsedToday(admin: Admin): Promise<number> {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  const { count } = await admin
    .from("chat_messages")
    .select("id", { count: "exact", head: true })
    .eq("sender", "bot")
    .gte("created_at", start.toISOString());
  return count ?? 0;
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([p, new Promise<T>((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

async function askAi(ai: AiBinding, faqs: FaqEntry[], history: { role: "user" | "assistant"; content: string }[]): Promise<string | null | undefined> {
  const messages = [{ role: "system", content: buildSystemPrompt(faqs) }, ...history.slice(-8)];
  for (const model of MODELS) {
    try {
      const out = (await withTimeout(ai.run(model, { messages, max_tokens: 400, temperature: 0.2 }), AI_TIMEOUT_MS)) as
        | { response?: string; choices?: { message?: { content?: string } }[] }
        | undefined;
      const raw = out?.response ?? out?.choices?.[0]?.message?.content;
      if (typeof raw === "string") return parseModelReply(raw); // null = 模型要求转人工
    } catch {
      // 换下一个模型
    }
  }
  return undefined; // AI 不可用
}

/** 根据访客最新消息决定机器人怎么回 */
export async function decide(admin: Admin, conversationId: string, text: string, locale: string, hasImage: boolean): Promise<BotDecision> {
  if (text && wantsHuman(text)) return { kind: "handoff", reason: "asked" };
  if (!text && hasImage) return { kind: "handoff", reason: "image" };

  const faqs = await loadFaq(admin);
  const ai = DAILY_LIMIT > 0 ? await getAi() : null;
  if (ai && faqs.length > 0 && (await aiUsedToday(admin)) < DAILY_LIMIT) {
    const { data: rows } = await admin
      .from("chat_messages")
      .select("sender, body")
      .eq("conversation_id", conversationId)
      .order("id", { ascending: false })
      .limit(8);
    const history = (rows ?? [])
      .reverse()
      .filter((r) => r.body && (r.sender === "visitor" || r.sender === "bot"))
      .map((r) => ({ role: (r.sender === "visitor" ? "user" : "assistant") as "user" | "assistant", content: r.body as string }));
    const reply = await askAi(ai, faqs, history.length > 0 ? history : [{ role: "user", content: text }]);
    if (typeof reply === "string") return { kind: "answer", text: reply, via: "ai" };
    if (reply === null) return { kind: "handoff", reason: "unknown" };
  }

  const hit = matchFaq(text, faqs);
  if (hit) return { kind: "answer", text: faqAnswer(hit.entry, locale, t("humanHint", locale)), via: "faq" };
  return { kind: "handoff", reason: "unknown" };
}

/**
 * 访客发消息后调用：机器人在接待时自动回复一条；转人工时说明并停止机器人。
 * 出错不影响访客消息本身（已经写入）。
 */
export async function runBot(admin: Admin, conv: { id: string; bot_active: boolean }, text: string, locale: string, hasImage: boolean) {
  if (!conv.bot_active) return;
  try {
    const d = await decide(admin, conv.id, text, locale, hasImage);
    const body = d.kind === "answer" ? d.text : await handoffText(d.reason, locale);
    await admin.from("chat_messages").insert({ conversation_id: conv.id, sender: "bot", body });
    const now = new Date().toISOString();
    await admin
      .from("chat_conversations")
      .update({ last_message_at: now, ...(d.kind === "handoff" ? { bot_active: false } : {}) })
      .eq("id", conv.id);
  } catch {
    // 机器人失败时静默，访客消息照常由人工处理
  }
}
