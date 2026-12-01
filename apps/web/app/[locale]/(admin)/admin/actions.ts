"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type FlagResult = { ok: true } | { ok: false; error: string };

export type FlagKind = "factory" | "user" | "country";

/**
 * 后台开关（T17 系列）：厂家公开、用户启用、国家启用。
 *
 * 三张表都由 RLS 限定 admin 可写（factories_admin_write / profiles_admin_write /
 * countries_admin_write），这里再加一层角色校验，避免把 401 当业务错误显示给用户。
 * 只改一个布尔字段，不做任何级联——需要级联的地方由数据库约束或触发器负责。
 */
export async function setFlag(input: { kind: FlagKind; id: string; value: boolean }): Promise<FlagResult> {
  const session = await getSession();
  if (!session || session.role !== "admin") return { ok: false, error: "forbidden" };

  const id = input.id.trim();
  if (!id) return { ok: false, error: "invalid_id" };

  const supabase = await createClient();
  let error: { message: string } | null = null;

  if (input.kind === "factory") {
    ({ error } = await supabase.from("factories").update({ is_public: input.value }).eq("id", id));
  } else if (input.kind === "user") {
    ({ error } = await supabase.from("profiles").update({ is_active: input.value }).eq("id", id));
  } else {
    ({ error } = await supabase.from("countries").update({ enabled: input.value }).eq("code", id));
  }

  if (error) return { ok: false, error: "unknown_error" };

  revalidatePath("/admin/factories");
  revalidatePath("/admin/users");
  revalidatePath("/admin/countries");
  revalidatePath("/factories");
  return { ok: true };
}
