"use server";
import { z } from "zod";
import { isLocale } from "@/lib/i18n/config";
import { redirect } from "@/lib/i18n/navigation";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { answerCatalogQuote, createCatalogQuote } from "@/lib/sites-backend/catalog-quotes";

const request = z.object({
  sku: z.string().min(1).max(128), country: z.enum(["ID","VN"]),
  quantity: z.coerce.number().int().min(1).max(1_000_000), note: z.string().trim().max(1000),
});
const answer = z.object({
  quote: z.uuid(), amount: z.coerce.number().int().min(1).max(900_000_000_000), reply: z.string().trim().min(1).max(2000),
});

export async function saveQuote(locale: string, data: FormData) {
  if (!isLocale(locale)) return;
  const session = await currentSitesAccount();
  if (session.status !== "signed-in") return redirect({ href: "/login", locale });
  const { db, account } = session;
  const raw = Object.fromEntries(data);
  let saved = false;
  if (account.role === "customer") {
    const parsed = request.safeParse(raw);
    saved = parsed.success && !!await createCatalogQuote(db, account.userId, parsed.data);
  } else if (["admin","cs","cs_lead"].includes(account.role)) {
    const parsed = answer.safeParse(raw);
    saved = parsed.success && !!await answerCatalogQuote(db, account.userId, parsed.data);
  }
  return redirect({ href: `/quotes?result=${saved ? "saved" : "invalid"}`, locale });
}
