import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import id from "@/messages/id.json";
import vi from "@/messages/vi.json";
import zh from "@/messages/zh.json";
import {
  DB_RECEIVE_ERRORS,
  RECEIVE_ERROR_CODES,
  isOwnReceiptPhotoPath,
  splitPhotoPath,
  toReceiveErrorCode,
  validateReceiveInput,
} from "@/lib/warehouse/receive";

const USER = "0000063a-0000-4000-8000-000000000003";
const OTHER = "0000063a-0000-4000-8000-000000000009";
const HASH = "a".repeat(64);
const photo = (n = 0, user = USER, ext = "jpg") => `${user}/2026-12/${String(n).padStart(64, "a").slice(0, 64)}.${ext}`;

const base = {
  subOrderId: "11111111-1111-4111-8111-111111111111",
  cartons: "3",
  weightKg: "42.5",
  volumeCbm: "0.75",
  photos: [photo(1)],
  qcResult: "pass",
  note: "",
};

describe("validateReceiveInput（服务端收货校验）", () => {
  it("合格、字段齐全时通过，并转成数据库参数", () => {
    const r = validateReceiveInput(base, USER);
    expect(r).toEqual({
      ok: true,
      args: {
        p_sub_order_id: base.subOrderId,
        p_cartons: 3,
        p_weight_kg: 42.5,
        p_volume_cbm: 0.75,
        p_photos: [photo(1)],
        p_qc_result: "pass",
        p_note: null,
      },
    });
  });

  it.each([["0"], ["-1"], ["1.5"], ["10001"], [""], ["abc"], [null]])("箱数 %s 被拒", (cartons) => {
    expect(validateReceiveInput({ ...base, cartons }, USER)).toEqual({ ok: false, error: "cartons_invalid" });
  });

  it.each([["0"], ["-3"], ["100000.01"], ["1.234"], [""], ["NaN"]])("重量 %s 被拒", (weightKg) => {
    expect(validateReceiveInput({ ...base, weightKg }, USER)).toEqual({ ok: false, error: "weight_invalid" });
  });

  it("重量上限 100000 kg 本身允许", () => {
    expect(validateReceiveInput({ ...base, weightKg: "100000" }, USER).ok).toBe(true);
  });

  it.each([["0"], ["1000.001"], ["0.0001"], [""]])("体积 %s 被拒", (volumeCbm) => {
    expect(validateReceiveInput({ ...base, volumeCbm }, USER)).toEqual({ ok: false, error: "volume_invalid" });
  });

  it("没有照片被拒", () => {
    expect(validateReceiveInput({ ...base, photos: [] }, USER)).toEqual({ ok: false, error: "photos_required" });
    expect(validateReceiveInput({ ...base, photos: "x" }, USER)).toEqual({ ok: false, error: "photos_required" });
  });

  it("重复的照片路径去重后再计数", () => {
    const r = validateReceiveInput({ ...base, photos: [photo(1), photo(1)] }, USER);
    expect(r.ok && r.args.p_photos).toEqual([photo(1)]);
  });

  it("超过 10 张被拒", () => {
    const photos = Array.from({ length: 11 }, (_, i) => photo(i + 1));
    expect(validateReceiveInput({ ...base, photos }, USER)).toEqual({ ok: false, error: "photos_too_many" });
  });

  it("别人上传的照片、格式不对的路径、PDF 都被拒", () => {
    for (const p of [photo(1, OTHER), `${USER}/2026-12/x.jpg`, photo(1, USER, "pdf"), `../${USER}/2026-12/${HASH}.jpg`]) {
      expect(validateReceiveInput({ ...base, photos: [p] }, USER)).toEqual({ ok: false, error: "photos_invalid" });
    }
    expect(validateReceiveInput({ ...base, photos: [42] }, USER)).toEqual({ ok: false, error: "photos_invalid" });
  });

  it("验收结论只能是 pass 或 fail", () => {
    expect(validateReceiveInput({ ...base, qcResult: "ok" }, USER)).toEqual({ ok: false, error: "qc_result_invalid" });
    expect(validateReceiveInput({ ...base, qcResult: null }, USER)).toEqual({ ok: false, error: "qc_result_invalid" });
  });

  it("不合格必须填写原因，空白不算", () => {
    expect(validateReceiveInput({ ...base, qcResult: "fail", note: "   " }, USER)).toEqual({ ok: false, error: "note_required" });
    const r = validateReceiveInput({ ...base, qcResult: "fail", note: "  布面有污渍 " }, USER);
    expect(r.ok && r.args).toMatchObject({ p_qc_result: "fail", p_note: "布面有污渍" });
  });

  it("备注最多 500 字", () => {
    expect(validateReceiveInput({ ...base, note: "x".repeat(501) }, USER)).toEqual({ ok: false, error: "note_too_long" });
  });
});

describe("isOwnReceiptPhotoPath / splitPhotoPath", () => {
  it("只接受 /api/upload 生成的本人路径", () => {
    expect(isOwnReceiptPhotoPath(`${USER}/2026-12/${HASH}.webp`, USER)).toBe(true);
    expect(isOwnReceiptPhotoPath(`${USER}/2026-13/${HASH}.jpg`, USER)).toBe(false);
    expect(isOwnReceiptPhotoPath(`${USER}/2026-12/${HASH}.jpg`, OTHER)).toBe(false);
  });

  it("拆出目录和文件名", () => {
    expect(splitPhotoPath(`${USER}/2026-12/${HASH}.jpg`)).toEqual({ dir: `${USER}/2026-12`, name: `${HASH}.jpg` });
  });
});

describe("toReceiveErrorCode（不把数据库原文给用户）", () => {
  it.each(DB_RECEIVE_ERRORS.map((c) => [c]))("数据库错误码 %s 原样保留", (code) => {
    expect(toReceiveErrorCode(code)).toBe(code);
    expect(toReceiveErrorCode(`${code}: detail`)).toBe(code);
  });

  it("未知或带敏感细节的报错一律 unknown_error", () => {
    expect(toReceiveErrorCode('duplicate key value violates unique constraint "x"')).toBe("unknown_error");
    expect(toReceiveErrorCode("")).toBe("unknown_error");
    expect(toReceiveErrorCode(undefined)).toBe("unknown_error");
  });
});

describe("收货错误提示的四种语言", () => {
  it.each([
    ["zh", zh],
    ["en", en],
    ["vi", vi],
    ["id", id],
  ])("%s 覆盖每一个错误码", (_, messages) => {
    const errors = (messages as { warehouse: { receiveErrors: Record<string, string> } }).warehouse.receiveErrors;
    for (const code of RECEIVE_ERROR_CODES) {
      expect(errors[code], code).toBeTruthy();
    }
    expect(Object.keys(errors).sort()).toEqual([...RECEIVE_ERROR_CODES].sort());
  });

  it("合格提示明确写出会触发工厂应付款", () => {
    expect(zh.warehouse.passWarning).toContain("应付款");
  });
});
