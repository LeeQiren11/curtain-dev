import { createHash } from "node:crypto";
import { UPLOAD_MAX_BYTES, UPLOAD_MIME_WHITELIST } from "@/lib/storage/buckets";

/**
 * 服务端上传校验（14.4）：类型白名单 + 大小上限 + 文件头魔数校验（不只信任 Content-Type）。
 * 凭证文件哈希（proof_hash）也在这里计算（9.2）。
 */
export type UploadCheck = { ok: true; mime: string; ext: string } | { ok: false; code: string };

const MAGIC: { mime: (typeof UPLOAD_MIME_WHITELIST)[number]; ext: string; test: (b: Uint8Array) => boolean }[] = [
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", test: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  {
    mime: "image/webp",
    ext: "webp",
    test: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP",
  },
  { mime: "application/pdf", ext: "pdf", test: (b) => String.fromCharCode(...b.slice(0, 5)) === "%PDF-" },
];

export function checkUpload(
  bytes: Uint8Array,
  declaredMime: string,
  opts: { maxBytes?: number; pdfMaxBytes?: number } = {},
): UploadCheck {
  if (bytes.byteLength === 0) return { ok: false, code: "upload_empty" };
  const hit = MAGIC.find((m) => m.test(bytes));
  const limit = hit?.mime === "application/pdf" && opts.pdfMaxBytes ? opts.pdfMaxBytes : opts.maxBytes ?? UPLOAD_MAX_BYTES;
  if (bytes.byteLength > limit) return { ok: false, code: "upload_too_large" };
  if (!hit) return { ok: false, code: "upload_type_not_allowed" };
  if (declaredMime && declaredMime !== hit.mime) return { ok: false, code: "upload_type_mismatch" };
  return { ok: true, mime: hit.mime, ext: hit.ext };
}

export function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
