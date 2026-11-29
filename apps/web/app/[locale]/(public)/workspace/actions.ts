"use server";

import { redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { changeAccountScope } from "@/lib/sites-backend/account-admin";

export async function saveRole(locale: string, data: FormData) {
  if (!isLocale(locale)) return redirect("/");
  const session = await currentSitesAccount();
  if (session.status !== "signed-in" || session.account.role !== "admin") {
    return redirect(`/${locale}/403`);
  }
  const field = (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
  const saved = await changeAccountScope(session.db, session.account.userId, {
    userId: field("userId"), role: field("role"), factoryId: field("factoryId"),
    countries: field("countries"), active: field("active") === "on",
  });
  redirect(`/${locale}/workspace?${saved ? "saved=1" : "error=1"}`);
}
