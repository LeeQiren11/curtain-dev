"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { publicEnv } from "@/lib/env.public";
import { LOCALES } from "@/lib/i18n/config";
import { CMS_META_FIELDS, isCmsKind, isSiteSlug } from "@/lib/cms/types";
import type { Json } from "@/lib/supabase/database.types";
import { HOURS_SETTING_KEY, normalizeRange } from "@/lib/chat/hours";
import { loadBusinessHours } from "@/lib/chat/hours-server";

/**
 * 后台内容管理（admin 专用）：网站页面、轮播/办公室/展会/展厅/图册/合作酒店/客服条目、
 * 收款账户（XTransfer）、客服联系渠道、产品图片说明与出厂价。
 * 权限以数据库 RLS 为准（0016：只有 admin 能写），这里先做角色检查给出清楚的错误。
 * 所有写操作都由数据库审计触发器记录。
 */

export type AdminResult = { ok: boolean; code?: string };
const OK: AdminResult = { ok: true };

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/svg+xml"];
const MAX_BYTES = 10 * 1024 * 1024;

async function requireAdmin() {
  const s = await getSession();
  if (!s || s.role !== "admin") throw new Error("forbidden_role");
  return { session: s, db: await createClient() };
}

function str(fd: FormData, k: string): string {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
}

function i18nFrom(fd: FormData, prefix: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const l of LOCALES) {
    const v = str(fd, `${prefix}.${l}`);
    if (v) out[l] = v;
  }
  return out;
}

/** 上传图片到公开桶 site-media，返回公开地址；没有选择文件时返回 null */
async function uploadImage(db: Awaited<ReturnType<typeof createClient>>, fd: FormData, field: string, folder: string): Promise<string | null> {
  const f = fd.get(field);
  if (!(f instanceof File) || f.size === 0) return null;
  if (!IMAGE_TYPES.includes(f.type)) throw new Error("file_type_invalid");
  if (f.size > MAX_BYTES) throw new Error("file_too_large");
  const ext = f.type === "image/svg+xml" ? "svg" : f.type.split("/")[1];
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await db.storage.from("site-media").upload(path, f, { contentType: f.type, upsert: false });
  if (error) throw new Error("upload_failed");
  return `${publicEnv.supabaseUrl}/storage/v1/object/public/site-media/${path}`;
}

function fail(e: unknown): AdminResult {
  const msg = e instanceof Error ? e.message : "";
  return { ok: false, code: /^[a-z_]+$/.test(msg) ? msg : "unknown_error" };
}

function refreshSite() {
  revalidatePath("/", "layout");
}

export async function savePageAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { session, db } = await requireAdmin();
    const slug = str(fd, "slug");
    if (!isSiteSlug(slug)) return { ok: false, code: "invalid_input" };
    const hero = await uploadImage(db, fd, "hero", `pages/${slug}`);
    const clearHero = str(fd, "clearHero") === "1";
    const row = {
      slug,
      title: i18nFrom(fd, "title") as Json,
      summary: i18nFrom(fd, "summary") as Json,
      body: i18nFrom(fd, "body") as Json,
      updated_by: session.userId,
      updated_at: new Date().toISOString(),
      ...(hero ? { hero_url: hero } : clearHero ? { hero_url: null } : {}),
    };
    const { error } = await db.from("site_pages").upsert(row);
    if (error) return { ok: false, code: "save_failed" };
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}

export async function saveItemAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { session, db } = await requireAdmin();
    const kind = str(fd, "kind");
    if (!isCmsKind(kind)) return { ok: false, code: "invalid_input" };
    const id = str(fd, "id");
    const image = await uploadImage(db, fd, "image", `cms/${kind}`);
    const meta: Record<string, string> = {};
    for (const k of CMS_META_FIELDS[kind]) {
      const v = str(fd, `meta.${k}`);
      if (v) meta[k] = v;
    }
    const row = {
      kind,
      title: i18nFrom(fd, "title") as Json,
      subtitle: i18nFrom(fd, "subtitle") as Json,
      body: i18nFrom(fd, "body") as Json,
      link_url: str(fd, "link_url") || null,
      meta: meta as Json,
      sort: Number.parseInt(str(fd, "sort") || "0", 10) || 0,
      is_active: fd.get("is_active") === "on",
      updated_by: session.userId,
      updated_at: new Date().toISOString(),
      ...(image ? { image_url: image } : str(fd, "clearImage") === "1" ? { image_url: null } : {}),
    };
    const { error } = id
      ? await db.from("cms_items").update(row).eq("id", id)
      : await db.from("cms_items").insert(row);
    if (error) return { ok: false, code: "save_failed" };
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}

/** 删除内容条目（只限网站展示内容，不涉及订单与付款数据） */
export async function deleteItemAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { db } = await requireAdmin();
    const id = str(fd, "id");
    if (!id) return { ok: false, code: "invalid_input" };
    const { error } = await db.from("cms_items").delete().eq("id", id);
    if (error) return { ok: false, code: "save_failed" };
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}

/** 收款账户（XTransfer / 银行 / 收款码）。不提供删除：停用即可，历史付款单仍保留当时的账户快照。 */
export async function savePaymentAccountAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { db } = await requireAdmin();
    const id = str(fd, "id");
    const type = str(fd, "type") === "qr" ? "qr" : "bank";
    const country = str(fd, "country_code");
    const currency = str(fd, "currency").toUpperCase();
    if (!country || !currency) return { ok: false, code: "invalid_input" };
    const qr = await uploadImage(db, fd, "qr", "payment-qr");
    const details: Record<string, string> = {};
    for (const k of ["provider", "bank_name", "bank_address", "swift", "branch", "beneficiary_address", "remark"]) {
      const v = str(fd, `details.${k}`);
      if (v) details[k] = v;
    }
    const row = {
      country_code: country,
      type,
      label: i18nFrom(fd, "label") as Json,
      account_name: str(fd, "account_name") || null,
      account_no: str(fd, "account_no") || null,
      currency,
      details: details as Json,
      is_active: fd.get("is_active") === "on",
      ...(qr ? { qr_image_url: qr } : {}),
    };
    const { error } = id
      ? await db.from("payment_accounts").update(row).eq("id", id)
      : await db.from("payment_accounts").insert(row);
    if (error) return { ok: false, code: "save_failed" };
    revalidatePath("/[locale]/admin/payment-accounts", "page");
    return OK;
  } catch (e) {
    return fail(e);
  }
}

const CHANNELS = ["whatsapp", "zalo", "wechat", "email", "facebook", "instagram", "messenger", "line", "telegram"];

export async function saveChannelAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { db } = await requireAdmin();
    const id = str(fd, "id");
    const channel = str(fd, "channel");
    const country = str(fd, "country_code");
    if (!CHANNELS.includes(channel) || !country) return { ok: false, code: "invalid_input" };
    const qr = channel === "wechat" ? await uploadImage(db, fd, "qr", "wechat") : null;
    const value = qr ?? str(fd, "value");
    if (!value) return { ok: false, code: "invalid_input" };
    const row = {
      channel,
      country_code: country,
      value,
      enabled: fd.get("enabled") === "on",
      sort: Number.parseInt(str(fd, "sort") || "0", 10) || 0,
    };
    const { error } = id
      ? await db.from("contact_channels").update(row).eq("id", id)
      : await db.from("contact_channels").insert(row);
    if (error) return { ok: false, code: "save_failed" };
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}

export async function deleteChannelAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { db } = await requireAdmin();
    const id = str(fd, "id");
    if (!id) return { ok: false, code: "invalid_input" };
    const { error } = await db.from("contact_channels").delete().eq("id", id);
    if (error) return { ok: false, code: "save_failed" };
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}

/** 产品：名称、说明、封面图、上架状态 */
export async function saveProductAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { db } = await requireAdmin();
    const id = str(fd, "id");
    if (!id) return { ok: false, code: "invalid_input" };
    const cover = await uploadImage(db, fd, "cover", "products");
    const status = str(fd, "status");
    const row = {
      name: i18nFrom(fd, "name") as Json,
      description: i18nFrom(fd, "description") as Json,
      ...(["draft", "pending_review", "published", "hidden"].includes(status) ? { status } : {}),
      ...(cover ? { cover_url: cover } : {}),
    };
    const { error } = await db.from("products").update(row).eq("id", id);
    if (error) return { ok: false, code: "save_failed" };
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}

/** SKU：出厂价（售价由数据库按加价规则自动重算，前端不计算）、起订量、交期、图片 */
export async function saveSkuAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { db } = await requireAdmin();
    const id = str(fd, "id");
    if (!id) return { ok: false, code: "invalid_input" };
    const price = Number(str(fd, "factory_price_cny"));
    const moq = Number(str(fd, "moq"));
    const lead = Number.parseInt(str(fd, "lead_time_days"), 10);
    const image = await uploadImage(db, fd, "image", "skus");
    const skuRow: { is_active: boolean; moq?: number; lead_time_days?: number; images?: string[] } = { is_active: fd.get("is_active") === "on" };
    if (Number.isFinite(moq) && moq > 0) skuRow.moq = moq;
    if (Number.isFinite(lead) && lead >= 0) skuRow.lead_time_days = lead;
    if (image) {
      const { data: cur } = await db.from("skus").select("images").eq("id", id).maybeSingle();
      skuRow.images = [image, ...((cur?.images as string[] | null) ?? [])].slice(0, 12);
    }
    const { error } = await db.from("skus").update(skuRow).eq("id", id);
    if (error) return { ok: false, code: "save_failed" };
    if (Number.isFinite(price) && price > 0) {
      const { error: e2 } = await db.from("sku_costs").upsert({ sku_id: id, factory_price_cny: price });
      if (e2) return { ok: false, code: "save_failed" };
    }
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}

/** 客服负责的国家（网页对话按访客国家分配给这些客服；也决定客服能看到哪些国家的订单与对话） */
export async function saveAgentCountriesAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { db } = await requireAdmin();
    const id = str(fd, "id");
    if (!id) return { ok: false, code: "invalid_input" };
    const countries = fd.getAll("countries").map(String).filter((c) => ["VN", "MY", "ID", "TH"].includes(c));
    const { error } = await db.from("profiles").update({ agent_countries: countries }).eq("id", id).in("role", ["cs", "cs_lead"]);
    if (error) return { ok: false, code: "save_failed" };
    revalidatePath("/[locale]/admin/users", "page");
    return OK;
  } catch (e) {
    return fail(e);
  }
}

/** 客服上班时间（中国时间）：存 app_settings.cs_business_hours，网页对话、机器人转人工话术和页尾都读它 */
export async function saveBusinessHoursAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  try {
    const { session, db } = await requireAdmin();
    const open = str(fd, "open").slice(0, 5);
    const close = str(fd, "close").slice(0, 5);
    const time = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!time.test(open) || !time.test(close) || close <= open) return { ok: false, code: "invalid_hours" };
    const weekdays = fd.getAll("weekdays").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n >= 1 && n <= 7);
    const lines = (k: string) => str(fd, k).split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    const holidays = lines("holidays").map(normalizeRange);
    const workdays = lines("workdays").map(normalizeRange);
    if (holidays.includes(null) || workdays.includes(null)) return { ok: false, code: "invalid_hours" };
    const value = { open, close, weekdays: [...new Set(weekdays)].sort(), holidays, workdays } as Json;
    const { error } = await db
      .from("app_settings")
      .upsert({ key: HOURS_SETTING_KEY, value, description: "客服上班时间（中国时间）", updated_by: session.userId, updated_at: new Date().toISOString() });
    if (error) return { ok: false, code: "save_failed" };
    await loadBusinessHours(true);
    refreshSite();
    return OK;
  } catch (e) {
    return fail(e);
  }
}
