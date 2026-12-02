"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKETS } from "@/lib/storage/buckets";
import { uuidLike } from "@/lib/validation/order";
import {
  splitPhotoPath,
  toReceiveErrorCode,
  validateReceiveInput,
  type ReceiveErrorCode,
  type ReceiveInput,
} from "@/lib/warehouse/receive";

export type ReceiveResult = { ok: true; qcResult: "pass" | "fail" } | { ok: false; error: ReceiveErrorCode };

/** 核对每张照片确实已在私有桶 receipt-photos 中（路径格式与归属已由 validateReceiveInput 校验）。 */
async function photosExist(paths: string[]): Promise<boolean> {
  const storage = createAdminClient().storage.from(BUCKETS.receiptPhotos.id);
  for (const p of paths) {
    const { dir, name } = splitPhotoPath(p);
    const { data, error } = await storage.list(dir, { search: name, limit: 2 });
    if (error || !data?.some((o) => o.name === name)) return false;
  }
  return true;
}

/**
 * 仓库收货（fn_wh_receive）。
 *
 * 只允许 warehouse：数据库函数本身也只放行 warehouse，这里先拦，避免管理员点了才报错。
 * "合格"会立即给工厂生成应付款，"不合格"会把备货单置为 qc_failed，两者都不能撤销，
 * 所以界面上有二次确认，这里再做一遍完整校验，不信任前端。
 * 重复提交由数据库兜底：行锁加状态检查，第二次返回 sub_order_state_invalid。
 */
export async function receiveSubOrder(input: ReceiveInput): Promise<ReceiveResult> {
  const session = await getSession();
  if (!session || session.role !== "warehouse") return { ok: false, error: "forbidden_role" };
  if (!uuidLike.safeParse(input.subOrderId).success) return { ok: false, error: "sub_order_not_found" };

  const checked = validateReceiveInput(input, session.userId);
  if (!checked.ok) return { ok: false, error: checked.error };

  try {
    if (!(await photosExist(checked.args.p_photos))) return { ok: false, error: "photo_missing" };
  } catch {
    return { ok: false, error: "unknown_error" };
  }

  const supabase = await createClient();
  // 生成的类型把可空的 p_note 标成了 string；数据库接受 null 表示"无备注"。仅此处收窄。
  const { error } = await supabase.rpc("fn_wh_receive", {
    ...checked.args,
    p_note: checked.args.p_note as unknown as string,
  });
  if (error) return { ok: false, error: toReceiveErrorCode(error.message) };

  revalidatePath("/warehouse/inbound");
  revalidatePath(`/warehouse/inbound/${input.subOrderId}`);
  return { ok: true, qcResult: checked.args.p_qc_result };
}
