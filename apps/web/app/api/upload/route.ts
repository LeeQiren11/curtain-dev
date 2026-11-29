import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import type { Role } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/supabase/admin";
import { BUCKETS, type BucketKey } from "@/lib/storage/buckets";
import { checkUpload, sha256Hex } from "@/lib/security/upload";
import { LIMITS, rateLimit } from "@/lib/security/rate-limit";
import { badRequest, forbidden, tooMany, unauthorized } from "@/lib/security/http";

/**
 * 统一上传接口（14.4、9.2）：
 *  - 必须登录；按角色限制可写的桶；
 *  - 服务端校验类型（魔数）与大小；
 *  - 计算 sha256 作为 proof_hash 返回（凭证防重复使用由 fn_submit_payment 的唯一索引兜底）；
 *  - 返回存储路径（私有桶不返回公开地址，查看时另行生成签名链接）。
 * TODO(T07A): 产品图在此生成缩略图与 WebP（16.3），届时再说明是否引入 sharp。
 */
export const dynamic = "force-dynamic";

const WRITERS: Record<BucketKey, readonly Role[]> = {
  paymentProofs: ["customer", "cs", "cs_lead"],
  receiptPhotos: ["warehouse", "admin"],
  shippingPhotos: ["factory"],
  productImages: ["factory", "admin"],
  factoryImages: ["factory", "admin"],
  customsDocs: ["warehouse", "admin"],
};

const purposeSchema = z.enum(Object.keys(BUCKETS) as [BucketKey, ...BucketKey[]]);

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return unauthorized();
  if (!rateLimit(`upload:${session.userId}`, LIMITS.upload.limit, LIMITS.upload.windowMs)) return tooMany();

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const purpose = purposeSchema.safeParse(form?.get("purpose"));
  if (!(file instanceof File) || !purpose.success) return badRequest();
  if (!WRITERS[purpose.data].includes(session.role)) return forbidden();

  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = checkUpload(bytes, file.type);
  if (!check.ok) return badRequest(check.code);

  const hash = sha256Hex(bytes);
  const bucket = BUCKETS[purpose.data];
  const path = `${session.userId}/${new Date().toISOString().slice(0, 7)}/${hash}.${check.ext}`;
  const { error } = await createAdminClient()
    .storage.from(bucket.id)
    .upload(path, bytes, { contentType: check.mime, upsert: false });
  if (error && !/exists/i.test(error.message)) return NextResponse.json({ error: "upload_failed" }, { status: 500 });

  return NextResponse.json({ bucket: bucket.id, path, hash });
}
