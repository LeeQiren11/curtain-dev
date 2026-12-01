"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import type { I18nText } from "@/lib/factory/products";

export type ProfileState = { ok: true } | { ok: false; error: string };

function compact(text: I18nText | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!text) return out;
  for (const locale of ["zh", "en", "vi", "id"] as const) {
    const value = (text[locale] ?? "").trim();
    if (value) out[locale] = value;
  }
  return out;
}

/**
 * 提交厂家资料（T07A）。写入 profile_draft 并把 profile_status 置为 pending_review，
 * 运营审核通过后才覆盖正式资料——工厂不能直接改公开页面。
 */
export async function submitProfile(input: {
  name: I18nText;
  intro: I18nText;
  capacity: I18nText;
  certifications: string[];
  coverUrl: string | null;
}): Promise<ProfileState> {
  const session = await getSession();
  if (!session || session.role !== "factory") return { ok: false, error: "forbidden" };

  const name = compact(input.name);
  if (!name.zh) return { ok: false, error: "name_zh_required" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("fn_factory_submit_profile", {
    p_name: name,
    p_intro: compact(input.intro),
    p_capacity: compact(input.capacity),
    p_certifications: input.certifications.filter((c) => c.trim().length > 0),
    p_cover_url: input.coverUrl ?? "",
  });

  if (error) {
    const code = (error.message.trim().split("\n")[0] ?? "").trim();
    return { ok: false, error: code === "forbidden_role" || code === "name_zh_required" ? code : "unknown_error" };
  }

  revalidatePath("/factory/profile");
  return { ok: true };
}
