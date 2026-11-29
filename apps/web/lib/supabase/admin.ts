import "server-only";
import { createClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env.public";
import { requireEnv } from "@/lib/env.server";
import type { Database } from "./database.types";

/**
 * service_role 客户端：绕过 RLS。只允许在以下场景使用（docs/FRAMEWORK.md §5）：
 *   - Webhook（付款、Chatwoot、GPS）与定时任务（app/api/cron/*）
 *   - 文件上传接口写入私有存储桶、生成签名链接
 *   - 种子脚本
 * 页面和普通接口一律用 lib/supabase/server.ts，让 RLS 生效。
 * 业务状态变更仍然只能调用 fn_* 函数，不得用本客户端直接 update 订单/付款/备货单。
 */
export function createAdminClient() {
  return createClient<Database>(publicEnv.supabaseUrl, requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
