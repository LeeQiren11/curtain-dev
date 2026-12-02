/**
 * 仓库收货（任务 6 第二个 PR）：服务端输入校验与错误码映射。纯函数，便于单测。
 *
 * 为什么服务端要再校验一遍（审核意见 2.3）：
 *  - fn_wh_receive 不检查箱数，空值、负数都能写进去；
 *  - 函数只检查照片数组非空，不检查路径是谁上传的、文件是否存在；
 *  - "合格"会立即给工厂生成应付款，"不合格"会把备货单置为 qc_failed，两者都没有撤销途径。
 * 所以这里拦下明显的输错（多打一个零等），并要求照片路径必须是当前操作者经 /api/upload 上传的格式。
 * 文件是否真的存在由 actions.ts 用存储接口核对。
 */

export const RECEIVE_LIMITS = {
  cartonsMax: 10_000,
  weightKgMax: 100_000,
  volumeCbmMax: 1_000,
  photosMin: 1,
  photosMax: 10,
  noteMax: 500,
} as const;

/** 数据库 fn_wh_receive 抛出的错误码。 */
export const DB_RECEIVE_ERRORS = [
  "forbidden_role",
  "qc_result_invalid",
  "photos_required",
  "measure_required",
  "sub_order_not_found",
  "sub_order_state_invalid",
] as const;

/** 服务端校验与上传环节的错误码。 */
export const APP_RECEIVE_ERRORS = [
  "cartons_invalid",
  "weight_invalid",
  "volume_invalid",
  "photos_invalid",
  "photos_too_many",
  "photo_missing",
  "note_required",
  "note_too_long",
  "upload_failed",
  "unknown_error",
] as const;

export const RECEIVE_ERROR_CODES = [...DB_RECEIVE_ERRORS, ...APP_RECEIVE_ERRORS] as const;
export type ReceiveErrorCode = (typeof RECEIVE_ERROR_CODES)[number];

const KNOWN = new Set<string>(RECEIVE_ERROR_CODES);

/** 把数据库报错转成已知错误码；未知的一律 unknown_error，不把数据库原文给用户看。 */
export function toReceiveErrorCode(message: string | undefined | null): ReceiveErrorCode {
  const m = /^([a-z][a-z0-9_]*)(?::|$)/.exec((message ?? "").trim().split("\n")[0] ?? "");
  const code = m?.[1];
  return code && KNOWN.has(code) ? (code as ReceiveErrorCode) : "unknown_error";
}

export type QcResult = "pass" | "fail";

export type ReceiveInput = {
  subOrderId: string;
  cartons: unknown;
  weightKg: unknown;
  volumeCbm: unknown;
  photos: unknown;
  qcResult: unknown;
  note?: unknown;
};

export type ReceiveArgs = {
  p_sub_order_id: string;
  p_cartons: number;
  p_weight_kg: number;
  p_volume_cbm: number;
  p_photos: string[];
  p_qc_result: QcResult;
  p_note: string | null;
};

export type ReceiveValidation = { ok: true; args: ReceiveArgs } | { ok: false; error: ReceiveErrorCode };

function toNumber(v: unknown): number {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "") return Number(v.trim());
  return Number.NaN;
}

/** 小数位数不超过 n（数据库列：重量 numeric(10,2)，体积 numeric(10,3)）。 */
function decimalsAtMost(v: number, n: number): boolean {
  const scaled = v * 10 ** n;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
}

/**
 * 照片路径必须与 /api/upload 生成的格式一致：<当前用户编号>/<YYYY-MM>/<64 位哈希>.<jpg|png|webp>。
 * 收货照片不接受 PDF。
 */
export function isOwnReceiptPhotoPath(path: string, userId: string): boolean {
  const m = /^([0-9a-f-]{36})\/(\d{4})-(\d{2})\/[0-9a-f]{64}\.(jpg|png|webp)$/.exec(path);
  if (!m) return false;
  const month = Number(m[3]);
  return m[1] === userId.toLowerCase() && month >= 1 && month <= 12;
}

export function validateReceiveInput(input: ReceiveInput, userId: string): ReceiveValidation {
  const L = RECEIVE_LIMITS;

  const cartons = toNumber(input.cartons);
  if (!Number.isInteger(cartons) || cartons < 1 || cartons > L.cartonsMax) return { ok: false, error: "cartons_invalid" };

  const weight = toNumber(input.weightKg);
  if (!Number.isFinite(weight) || weight <= 0 || weight > L.weightKgMax || !decimalsAtMost(weight, 2)) {
    return { ok: false, error: "weight_invalid" };
  }

  const volume = toNumber(input.volumeCbm);
  if (!Number.isFinite(volume) || volume <= 0 || volume > L.volumeCbmMax || !decimalsAtMost(volume, 3)) {
    return { ok: false, error: "volume_invalid" };
  }

  if (!Array.isArray(input.photos)) return { ok: false, error: "photos_required" };
  if (input.photos.some((p) => typeof p !== "string")) return { ok: false, error: "photos_invalid" };
  const photos = [...new Set(input.photos as string[])];
  if (photos.length < L.photosMin) return { ok: false, error: "photos_required" };
  if (photos.length > L.photosMax) return { ok: false, error: "photos_too_many" };
  if (!photos.every((p) => isOwnReceiptPhotoPath(p, userId))) return { ok: false, error: "photos_invalid" };

  if (input.qcResult !== "pass" && input.qcResult !== "fail") return { ok: false, error: "qc_result_invalid" };

  const rawNote = typeof input.note === "string" ? input.note.trim() : "";
  if (rawNote.length > L.noteMax) return { ok: false, error: "note_too_long" };
  // 不合格必须写明原因：备货单会进入 qc_failed，之后要靠这条备注和工厂沟通。
  if (input.qcResult === "fail" && rawNote === "") return { ok: false, error: "note_required" };

  return {
    ok: true,
    args: {
      p_sub_order_id: input.subOrderId,
      p_cartons: cartons,
      p_weight_kg: weight,
      p_volume_cbm: volume,
      p_photos: photos,
      p_qc_result: input.qcResult,
      p_note: rawNote === "" ? null : rawNote,
    },
  };
}

/** 照片路径拆成"目录 + 文件名"，用于在存储桶中按目录查找文件。 */
export function splitPhotoPath(path: string): { dir: string; name: string } {
  const i = path.lastIndexOf("/");
  return { dir: path.slice(0, i), name: path.slice(i + 1) };
}
