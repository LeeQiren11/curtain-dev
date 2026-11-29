import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSession } from "@/lib/auth/session";
import { BUCKETS, SIGNED_URL_TTL_SECONDS } from "./buckets";

/**
 * 私有桶对象的短时签名链接（14.4、9.2）。
 * 付款凭证、验收照片等私有桶只能通过服务端生成的有时效链接访问，
 * 因此用 service_role 客户端生成签名 URL，页面临时预览用，不对外长期暴露。
 * 日志中不得出现凭证地址（14.4），本函数只在调用方需要时返回链接，不打印。
 */
async function signPrivateObject(bucketId: string, path: string): Promise<string | null> {
  if (!path || /[:\\\\\u0000-\u001f]/.test(path) || path.startsWith("/") || path.split("/").some((part) => part === ".." || part === ".")) return null;
  const { data, error } = await createAdminClient()
    .storage.from(bucketId)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error) return null;
  return data.signedUrl ?? null;
}

/** 付款凭证签名链接（T11 财务端预览用）。proof_url 存的是 payment-proofs 桶内的对象路径。 */
export async function signPaymentProof(path: string): Promise<string | null> {
  const session = await getSession();
  if (!session || (session.role !== "finance" && session.role !== "admin")) return null;
  return signPrivateObject(BUCKETS.paymentProofs.id, path);
}
