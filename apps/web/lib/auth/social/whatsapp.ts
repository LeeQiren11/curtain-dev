"use server";

import { redirect as nextRedirect } from "next/navigation";
import { requireEnv } from "@/lib/env.server";
import { createAdminClient } from "@/lib/supabase/admin";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { completeSocialLogin, landingForCurrentUser, localeOf, siteUrl, whatsappConfig } from "./server";
import { normalizePhone, otpCode, safeNext, sha256Hex } from "./pure";

/**
 * WhatsApp 验证码登录（迁移 0019）：
 *   1. 输入带区号的手机号 → 通过 WhatsApp Cloud API 发送 Meta 审核过的“身份验证”模板，内含 6 位验证码；
 *   2. 输入验证码 → 数据库函数校验（10 分钟有效、最多 5 次、60 秒内不重发）→ 登录或关联账号。
 * 验证码只存哈希。
 */
export type WhatsAppState =
  | { step: "phone"; error?: string }
  | { step: "code"; phone: string; error?: string };

export type WhatsAppContext = { locale: string; mode: "signin" | "link"; next: string | null };

/** 表单统一入口：intent=send 发码，intent=verify 校验 */
export async function whatsAppAction(ctx: WhatsAppContext, _prev: WhatsAppState, formData: FormData): Promise<WhatsAppState> {
  return formData.get("intent") === "verify" ? verifyCode(ctx, formData) : sendCode(formData);
}

const GRAPH = "https://graph.facebook.com/v24.0";

async function codeHash(phone: string, code: string): Promise<string> {
  // 以 service_role 密钥作“盐”，数据库里的哈希无法离线反推验证码
  return sha256Hex(`${phone}:${code}:${requireEnv("SUPABASE_SERVICE_ROLE_KEY").slice(-32)}`);
}

async function sendTemplate(phone: string, code: string): Promise<boolean> {
  const cfg = whatsappConfig();
  if (!cfg) return false;
  const res = await fetch(`${GRAPH}/${encodeURIComponent(cfg.phoneNumberId)}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${cfg.token}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: phone,
      type: "template",
      template: {
        name: cfg.template,
        language: { code: cfg.lang },
        components: [
          { type: "body", parameters: [{ type: "text", text: code }] },
          { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: code }] },
        ],
      },
    }),
    signal: AbortSignal.timeout(10_000),
  });
  return res.ok;
}

async function sendCode(formData: FormData): Promise<WhatsAppState> {
  if (!whatsappConfig()) return { step: "phone", error: "unavailable" };
  const phone = normalizePhone(formData.get("phone"));
  if (!phone) return { step: "phone", error: "invalid_phone" };
  if (!rateLimit(`auth:wa:${phone}`, LIMITS.auth.limit, LIMITS.auth.windowMs)) return { step: "phone", error: "too_many" };

  const code = otpCode();
  const admin = createAdminClient();
  const { data: r, error } = await admin.rpc("fn_whatsapp_otp_issue", { p_phone: phone, p_code_hash: await codeHash(phone, code) });
  if (error) return { step: "phone", error: "send_failed" };
  if (r === "cooldown") return { step: "code", phone, error: "cooldown" };
  if (r !== "ok") return { step: "phone", error: "too_many" };

  try {
    if (!(await sendTemplate(phone, code))) return { step: "phone", error: "send_failed" };
  } catch {
    return { step: "phone", error: "send_failed" };
  }
  return { step: "code", phone };
}

async function verifyCode(ctx: WhatsAppContext, formData: FormData): Promise<WhatsAppState> {
  const phone = normalizePhone(`+${String(formData.get("phone") ?? "").replace(/^\+/, "")}`);
  const code = String(formData.get("code") ?? "").replace(/\D/g, "");
  if (!phone) return { step: "phone", error: "invalid_phone" };
  if (code.length !== 6) return { step: "code", phone, error: "wrong_code" };
  const locale = localeOf(ctx.locale);

  const admin = createAdminClient();
  const { data: r, error } = await admin.rpc("fn_whatsapp_otp_check", { p_phone: phone, p_code_hash: await codeHash(phone, code) });
  if (error) return { step: "code", phone, error: "failed" };
  if (r === "wrong") return { step: "code", phone, error: "wrong_code" };
  if (r === "too_many") return { step: "phone", error: "too_many" };
  if (r !== "ok") return { step: "phone", error: "expired" };

  const result = await completeSocialLogin({ provider: "whatsapp", uid: phone, name: `+${phone}` }, ctx.mode === "link" ? "link" : "signin", locale);
  if (!result.ok) return { step: "phone", error: result.error };
  if (result.linked && ctx.mode === "link") nextRedirect(siteUrl(locale, "/account", { social_linked: "whatsapp" }));
  const target = await landingForCurrentUser(locale, safeNext(ctx.next));
  if (!target) return { step: "phone", error: "disabled" };
  nextRedirect(target);
}
