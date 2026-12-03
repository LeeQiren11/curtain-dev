"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import type { Role } from "@/lib/auth/roles";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { callRpc, type RpcName } from "@/lib/rpc";
import { BUCKETS, type BucketKey } from "@/lib/storage/buckets";
import { checkUpload, sha256Hex } from "@/lib/security/upload";
import type { AdminResult } from "@/lib/admin/cms-actions";
import { uuidLike } from "@/lib/validation/order";

/**
 * 运营动作（工厂备货 T12、仓库批次 T14、财务结算 T23）。
 * 每个动作：先按角色拦截（给出清楚的错误），再调用数据库 fn_*（真正的权限与状态校验在数据库里）。
 * 表单统一用 components/backoffice/AdminForm，返回 { ok, code }，错误码对应 i18n 的 errors.*。
 */

const id = uuidLike;
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

function str(fd: FormData, k: string, max = 200): string {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

async function guard(roles: readonly Role[]) {
  const s = await getSession();
  if (!s || !roles.includes(s.role)) return null;
  return s;
}

async function rpc(name: RpcName, args: Record<string, unknown>, paths: string[]): Promise<AdminResult> {
  const db = await createClient();
  const res = await callRpc(db, name, args);
  if (!res.ok) return { ok: false, code: res.code };
  for (const p of paths) revalidatePath(p, "page");
  return { ok: true };
}

/** 把表单里的文件上传到私有桶，路径 <uid>/<YYYY-MM>/<sha256>.<ext>（与 /api/upload 一致） */
async function uploadFiles(fd: FormData, field: string, bucket: BucketKey, uid: string, max: number): Promise<string[]> {
  const files = fd.getAll(field).filter((f): f is File => f instanceof File && f.size > 0).slice(0, max);
  const storage = createAdminClient().storage.from(BUCKETS[bucket].id);
  const out: string[] = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    const check = checkUpload(bytes, f.type);
    if (!check.ok) throw new Error(check.code);
    const path = `${uid}/${new Date().toISOString().slice(0, 7)}/${sha256Hex(bytes)}.${check.ext}`;
    const { error } = await storage.upload(path, bytes, { contentType: check.mime, upsert: false });
    if (error && !/exists/i.test(error.message)) throw new Error("upload_failed");
    out.push(path);
  }
  return out;
}

function fail(e: unknown): AdminResult {
  const msg = e instanceof Error ? e.message : "";
  return { ok: false, code: /^[a-z_]+$/.test(msg) ? msg : "unknown_error" };
}

// ---------------------------------------------------------------------
// 工厂端 T12
// ---------------------------------------------------------------------
const DISPATCH_PATHS = ["/[locale]/factory/dispatches", "/[locale]/factory/dispatches/[id]"];

export async function factoryStepAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(["factory"]))) return { ok: false, code: "forbidden_role" };
  const sub = id.safeParse(fd.get("subOrderId"));
  const step = z.enum(["accept", "start", "rework"]).safeParse(fd.get("step"));
  if (!sub.success || !step.success) return { ok: false, code: "invalid_input" };
  const fn = step.data === "accept" ? "fn_factory_accept" : step.data === "start" ? "fn_factory_start" : "fn_factory_rework";
  return rpc(fn, { p_sub_order_id: sub.data }, DISPATCH_PATHS);
}

export async function factoryShipAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  const s = await guard(["factory"]);
  if (!s) return { ok: false, code: "forbidden_role" };
  const sub = id.safeParse(fd.get("subOrderId"));
  const eta = date.safeParse(str(fd, "expectedArrival"));
  const carrier = str(fd, "carrier", 100);
  const tracking = str(fd, "trackingNo", 100);
  if (!sub.success) return { ok: false, code: "invalid_input" };
  if (!carrier || !tracking) return { ok: false, code: "shipping_info_required" };
  if (!eta.success) return { ok: false, code: "expected_arrival_invalid" };
  try {
    const photos = await uploadFiles(fd, "photos", "shippingPhotos", s.userId, 10);
    if (photos.length) {
      const db = await createClient();
      // 先按“生产中”登记照片，再发货（照片在发货后也可补传）
      const r = await callRpc(db, "fn_factory_add_shipping_photos", { p_sub_order_id: sub.data, p_paths: photos });
      if (!r.ok) return { ok: false, code: r.code };
    }
  } catch (e) {
    return fail(e);
  }
  return rpc("fn_factory_ship", {
    p_sub_order_id: sub.data, p_carrier: carrier, p_tracking_no: tracking, p_expected_arrival: eta.data,
  }, DISPATCH_PATHS);
}

export async function factoryPhotosAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  const s = await guard(["factory"]);
  if (!s) return { ok: false, code: "forbidden_role" };
  const sub = id.safeParse(fd.get("subOrderId"));
  if (!sub.success) return { ok: false, code: "invalid_input" };
  try {
    const photos = await uploadFiles(fd, "photos", "shippingPhotos", s.userId, 10);
    if (photos.length === 0) return { ok: false, code: "photos_required" };
    return rpc("fn_factory_add_shipping_photos", { p_sub_order_id: sub.data, p_paths: photos }, DISPATCH_PATHS);
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------
// 仓库端 T14：批次、拼货、贴片、报关、单证
// ---------------------------------------------------------------------
const BATCH_PATHS = ["/[locale]/warehouse/batches", "/[locale]/warehouse/batches/[id]"];
const WH: readonly Role[] = ["warehouse", "admin"];

export async function createBatchAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(WH))) return { ok: false, code: "forbidden_role" };
  const mode = z.enum(["sea_lcl", "sea_fcl", "air", "road"]).safeParse(fd.get("mode"));
  const country = z.string().regex(/^[A-Z]{2}$/).safeParse(fd.get("destCountry"));
  const etd = str(fd, "etd");
  const eta = str(fd, "eta");
  if (!mode.success || !country.success) return { ok: false, code: "invalid_input" };
  if ((etd && !date.safeParse(etd).success) || (eta && !date.safeParse(eta).success)) return { ok: false, code: "invalid_input" };
  return rpc("fn_wh_create_batch", {
    p_mode: mode.data, p_dest_country: country.data,
    p_container_no: str(fd, "containerNo", 50) || null, p_bl_no: str(fd, "blNo", 50) || null,
    p_etd: etd || null, p_eta: eta || null,
  }, BATCH_PATHS);
}

export async function updateBatchAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(WH))) return { ok: false, code: "forbidden_role" };
  const batch = id.safeParse(fd.get("batchId"));
  const etd = str(fd, "etd");
  const eta = str(fd, "eta");
  if (!batch.success) return { ok: false, code: "invalid_input" };
  if ((etd && !date.safeParse(etd).success) || (eta && !date.safeParse(eta).success)) return { ok: false, code: "invalid_input" };
  return rpc("fn_wh_update_batch", {
    p_batch_id: batch.data, p_container_no: str(fd, "containerNo", 50), p_bl_no: str(fd, "blNo", 50),
    p_etd: etd || null, p_eta: eta || null,
  }, BATCH_PATHS);
}

export async function addToBatchAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(WH))) return { ok: false, code: "forbidden_role" };
  const batch = id.safeParse(fd.get("batchId"));
  const subs = fd.getAll("subOrderId").map((v) => id.safeParse(v));
  if (!batch.success || subs.length === 0 || subs.some((s) => !s.success)) return { ok: false, code: "pick_sub_orders" };
  const db = await createClient();
  for (const s of subs) {
    const r = await callRpc(db, "fn_wh_add_to_batch", { p_sub_order_id: s.data, p_batch_id: batch.data });
    if (!r.ok) return { ok: false, code: r.code };
  }
  for (const p of BATCH_PATHS) revalidatePath(p, "page");
  return { ok: true };
}

export async function releaseSubOrderAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(WH))) return { ok: false, code: "forbidden_role" };
  const sub = id.safeParse(fd.get("subOrderId"));
  if (!sub.success) return { ok: false, code: "invalid_input" };
  return rpc("fn_wh_release", { p_sub_order_id: sub.data }, BATCH_PATHS);
}

export async function registerTagsAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(WH))) return { ok: false, code: "forbidden_role" };
  const codes = str(fd, "codes", 20000).split(/[\s,，;；]+/).map((c) => c.trim()).filter(Boolean);
  if (codes.length === 0) return { ok: false, code: "invalid_input" };
  return rpc("fn_wh_register_gps_tags", { p_codes: codes.slice(0, 500), p_provider: str(fd, "provider", 30) || null }, BATCH_PATHS);
}

export async function bindGpsAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  const s = await guard(["warehouse"]);
  if (!s) return { ok: false, code: "forbidden_role" };
  const parcel = id.safeParse(fd.get("parcelId"));
  const tag = str(fd, "tagCode", 64);
  if (!parcel.success || !tag) return { ok: false, code: "invalid_input" };
  try {
    const [photo] = await uploadFiles(fd, "photo", "receiptPhotos", s.userId, 1);
    if (!photo) return { ok: false, code: "photo_required" };
    return rpc("fn_wh_bind_gps", { p_parcel_id: parcel.data, p_tag_code: tag, p_photo_url: photo }, BATCH_PATHS);
  } catch (e) {
    return fail(e);
  }
}

export async function unbindGpsAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(["warehouse"]))) return { ok: false, code: "forbidden_role" };
  const parcel = id.safeParse(fd.get("parcelId"));
  const reason = str(fd, "reason", 300);
  if (!parcel.success) return { ok: false, code: "invalid_input" };
  if (!reason) return { ok: false, code: "note_required" };
  return rpc("fn_wh_unbind_gps", { p_parcel_id: parcel.data, p_reason: reason }, BATCH_PATHS);
}

export async function advanceBatchAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(WH))) return { ok: false, code: "forbidden_role" };
  const batch = id.safeParse(fd.get("batchId"));
  const to = z.enum(["export_customs", "in_transit", "dest_customs", "delivered"]).safeParse(fd.get("to"));
  if (!batch.success || !to.success) return { ok: false, code: "invalid_input" };
  return rpc("fn_wh_advance_batch", { p_batch_id: batch.data, p_to: to.data }, BATCH_PATHS);
}

export async function customsEventAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(WH))) return { ok: false, code: "forbidden_role" };
  const batch = id.safeParse(fd.get("batchId"));
  const node = z.enum(["exported", "released", "cleared"]).safeParse(fd.get("node"));
  const at = str(fd, "occurredAt", 30);
  if (!batch.success || !node.success) return { ok: false, code: "invalid_input" };
  const when = at ? new Date(at) : new Date();
  if (Number.isNaN(when.getTime()) || when.getTime() > Date.now() + 60_000) return { ok: false, code: "occurred_at_required" };
  return rpc("fn_wh_customs_event", {
    p_batch_id: batch.data, p_node: node.data, p_occurred_at: when.toISOString(), p_note: str(fd, "note", 300) || null,
  }, BATCH_PATHS);
}

export async function addCustomsDocAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  const s = await guard(WH);
  if (!s) return { ok: false, code: "forbidden_role" };
  const batch = id.safeParse(fd.get("batchId"));
  const type = z.enum(["invoice", "packing_list", "bl", "export_decl", "coo", "container_photo", "other"]).safeParse(fd.get("docType"));
  if (!batch.success || !type.success) return { ok: false, code: "invalid_input" };
  try {
    const paths = await uploadFiles(fd, "file", "customsDocs", s.userId, 10);
    if (paths.length === 0) return { ok: false, code: "file_required" };
    const db = await createClient();
    for (const p of paths) {
      const r = await callRpc(db, "fn_wh_add_customs_doc", { p_batch_id: batch.data, p_doc_type: type.data, p_doc_no: str(fd, "docNo", 80), p_file_path: p });
      if (!r.ok) return { ok: false, code: r.code };
    }
    for (const p of BATCH_PATHS) revalidatePath(p, "page");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ---------------------------------------------------------------------
// 财务端 T23：工厂结算付款登记
// ---------------------------------------------------------------------
export async function markSettlementsPaidAction(_p: AdminResult, fd: FormData): Promise<AdminResult> {
  if (!(await guard(["finance", "admin"]))) return { ok: false, code: "forbidden_role" };
  const ids = fd.getAll("settlementId").map((v) => id.safeParse(v));
  const paidAt = date.safeParse(str(fd, "paidAt"));
  const ref = str(fd, "paidRef", 120);
  const amountRaw = str(fd, "amountCny", 30);
  if (ids.length === 0 || ids.some((r) => !r.success)) return { ok: false, code: "pick_settlements" };
  if (!paidAt.success) return { ok: false, code: "paid_at_invalid" };
  if (!ref) return { ok: false, code: "paid_ref_required" };
  let amount: number | null = null;
  if (amountRaw) {
    if (!/^\d+(\.\d{1,2})?$/.test(amountRaw)) return { ok: false, code: "amount_invalid" };
    amount = Number(amountRaw);
  }
  return rpc("fn_fin_mark_settlements_paid", {
    p_ids: ids.map((r) => r.data), p_paid_at: paidAt.data, p_ref: ref,
    p_note: str(fd, "note", 300) || null, p_amount_cny: amount,
  }, ["/[locale]/finance/settlements"]);
}
