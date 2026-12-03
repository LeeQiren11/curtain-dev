"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSession } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { callRpc } from "@/lib/rpc";
import type { AdminResult } from "@/lib/admin/cms-actions";
import { uuidLike } from "@/lib/validation/order";
import { checkAlbumSubmit, type AlbumSubmit } from "./shared";

/**
 * 电子图册（0019）。上传文件走 /api/upload（purpose=catalogAlbums，服务端校验类型与大小），
 * 这里只提交图册信息；工厂提交后待管理员审核，管理员提交直接发布。权限以数据库函数为准。
 */
export type AlbumResult = { ok: true; id: string } | { ok: false; error: string };

function refresh() {
  revalidatePath("/[locale]/factory/albums", "page");
  revalidatePath("/[locale]/admin/albums", "page");
  revalidatePath("/[locale]/factories", "page");
  revalidatePath("/[locale]/albums/[id]", "page");
}

export async function submitAlbumAction(input: AlbumSubmit): Promise<AlbumResult> {
  const session = await getSession();
  if (!session || (session.role !== "factory" && session.role !== "admin")) return { ok: false, error: "forbidden_role" };
  const check = checkAlbumSubmit(input);
  if (!check.ok) return { ok: false, error: check.error };
  const title: Record<string, string> = {};
  for (const l of ["zh", "en", "vi", "id"]) {
    const v = input.title[l]?.trim();
    if (v) title[l] = v.slice(0, 200);
  }
  const db = await createClient();
  const res = await callRpc<string>(db, "fn_submit_album", {
    p_album_id: input.albumId ?? null,
    p_category: input.category,
    p_title: title,
    p_source: input.source,
    p_pdf_url: input.pdfUrl,
    p_pages: input.pages,
    p_cover_url: input.coverUrl ?? null,
  });
  if (!res.ok) return { ok: false, error: res.code };
  refresh();
  return { ok: true, id: res.data };
}

const reviewSchema = z.object({
  id: uuidLike,
  decision: z.enum(["publish", "reject", "archive"]),
  note: z.string().max(500).optional(),
});

export async function reviewAlbumAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  const session = await getSession();
  if (!session || session.role !== "admin") return { ok: false, code: "forbidden_role" };
  const parsed = reviewSchema.safeParse({ id: fd.get("id"), decision: fd.get("decision"), note: String(fd.get("note") ?? "").trim() || undefined });
  if (!parsed.success) return { ok: false, code: "invalid_input" };
  const db = await createClient();
  const res = await callRpc(db, "fn_admin_review_album", { p_album_id: parsed.data.id, p_decision: parsed.data.decision, p_note: parsed.data.note ?? null });
  if (!res.ok) return { ok: false, code: res.code };
  refresh();
  return { ok: true };
}

export async function deleteAlbumAction(_prev: AdminResult, fd: FormData): Promise<AdminResult> {
  const session = await getSession();
  if (!session || session.role !== "factory") return { ok: false, code: "forbidden_role" };
  const id = uuidLike.safeParse(fd.get("id"));
  if (!id.success) return { ok: false, code: "invalid_input" };
  const db = await createClient();
  const res = await callRpc(db, "fn_factory_delete_album", { p_album_id: id.data });
  if (!res.ok) return { ok: false, code: res.code };
  refresh();
  return { ok: true };
}
