import "server-only";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { publicEnv } from "@/lib/env.public";
import type { Database } from "./database.types";

/**
 * 服务端组件 / Server Action / Route Handler 使用的客户端。
 * 以“当前登录用户”的身份访问数据库，RLS 生效。业务代码默认用它。
 */
export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient<Database>(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (list) => {
        try {
          list.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // 在 Server Component 中无法写 Cookie，会话刷新由 proxy.ts 负责
        }
      },
    },
  });
}
