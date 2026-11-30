"use server";
import { z } from "zod";
import { redirect } from "@/lib/i18n/navigation";
import { isLocale } from "@/lib/i18n/config";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { postSupportMessage } from "@/lib/sites-backend/support";
import { rateLimit } from "@/lib/security/rate-limit";

const fields = z.object({
  customer: z.string().min(1).max(256),
  country: z.enum(["ID", "VN"]),
  message: z.string().trim().min(1).max(2000),
});

export async function sendSupportMessage(locale: string, form: FormData) {
  if (!isLocale(locale)) return;
  const session = await currentSitesAccount();
  if (session.status !== "signed-in") return redirect({ href: "/login", locale });
  const parsed = fields.safeParse(Object.fromEntries(form));
  if (!parsed.success) return redirect({ href: "/support?error=1", locale });
  const { account, db } = session;
  const { country, message } = parsed.data;
  const customer = account.role === "customer" ? account.userId : parsed.data.customer;
  const saved = rateLimit(`support:${account.userId}`, 20, 60_000)
    && await postSupportMessage(db, account.userId, customer, country, message);
  const query = new URLSearchParams({ country });
  if (account.role !== "customer") query.set("thread", customer);
  if (!saved) query.set("error", "1");
  return redirect({ href: `/support?${query}`, locale });
}
