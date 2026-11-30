"use server";
import { z } from "zod";
import { isLocale } from "@/lib/i18n/config";
import { redirect } from "@/lib/i18n/navigation";
import { ADMIN_CATALOG, saveAdminSku } from "@/lib/sites-backend/catalog-admin";
import { currentSitesAccount } from "@/lib/sites-backend/identity";

const text = z.string().trim().min(1).max(128);
const namesSchema = z.object({ en: text, zh: z.string().trim().max(128), vi: z.string().trim().max(128), id: z.string().trim().max(128) });
const skuSchema = z.object({
  sku: z.string().max(128), productId: z.string().max(128), code: text,
  moq: z.coerce.number().int().min(1).max(1_000_000),
  unit: z.enum(["meter", "piece", "roll"]), published: z.enum(["0", "1"]),
});
const productSchema = z.object({ factory: text, category: z.enum(["curtain", "sheer", "sofa"]) });

export async function saveCatalogProduct(locale: string, data: FormData): Promise<void> {
  if (!isLocale(locale)) return;
  const session = await currentSitesAccount();
  if (session.status !== "signed-in" || session.account.role !== "admin") return redirect({ href: "/403", locale });
  const { db, account } = session;
  const form = Object.fromEntries(data);
  const names = namesSchema.safeParse({ en: form.en, zh: form.zh, vi: form.vi, id: form.id });
  let saved = false;
  let skuId: string | null = null;
  try {
    if (names.success && form.operation === "factory") {
      const code = text.parse(form.code);
      saved = !!await db.prepare(`INSERT INTO sites_factories(id,code,name,published)
        SELECT ?,?,?,1 WHERE ${ADMIN_CATALOG} RETURNING id`)
        .bind(crypto.randomUUID(), code, JSON.stringify(names.data), account.userId).first();
    } else if (form.operation === "sku") {
      const input = skuSchema.parse(form);
      const parent = input.productId ? null : productSchema.parse(form);
      if (!input.productId && !names.success) throw new Error("missing_product_name");
      skuId = await saveAdminSku(db, account.userId, {
        ...input, cents: 0, id: input.sku, factory: parent?.factory ?? "", category: parent?.category ?? "",
        names: JSON.stringify(names.data ?? {}), published: Number(input.published),
      });
      saved = !!skuId;
    }
  } catch {
    // Validation or a database constraint rejected the edit.
  }
  const target = skuId ? `&sku=${encodeURIComponent(skuId)}#catalog-uploads` : "";
  return redirect({ href: `/admin/products?result=${saved ? "saved" : "invalid"}${target}`, locale });
}
