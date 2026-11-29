import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env.public";
import { isRole, type Role } from "./roles";

export type SessionInfo = { userId: string; email: string | null; role: Role } | null;

/**
 * 当前用户与角色。角色通过 RPC auth_role()（security definer）获取，
 * 不依赖前端传入，也不需要先给 profiles 开放读取策略。
 * React cache 保证同一次请求只查一次。
 */
export const getSession = cache(async (): Promise<SessionInfo> => {
  // 先声明“按请求渲染”，保证受保护页面永远不会在构建时被预渲染成静态结果
  await connection();
  if (!isSupabaseConfigured()) return null;
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data: role } = await supabase.rpc("auth_role");
  if (!isRole(role)) return null; // 账号停用（is_active=false）时 auth_role() 返回 null
  return { userId: auth.user.id, email: auth.user.email ?? null, role };
});
