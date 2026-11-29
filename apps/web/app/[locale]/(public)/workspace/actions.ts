"use server";

import { redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { changeAccountScope } from "@/lib/sites-backend/account-admin";
import { reviewSitesPayment } from "@/lib/sites-backend/payment-review";
import { advanceDispatch } from "@/lib/sites-backend/dispatch";
import { saveCollectionAccount, saveMarket } from "@/lib/sites-backend/markets";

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

export async function savePaymentReview(locale: string, data: FormData) {
  if (!isLocale(locale)) return redirect("/");
  const session = await currentSitesAccount();
  if (session.status !== "signed-in" || !["admin", "finance"].includes(session.account.role)) {
    return redirect(`/${locale}/403`);
  }
  const paymentId = data.get("paymentId");
  const decision = data.get("decision");
  const note = data.get("note");
  const amount = data.get("amount");
  const valid = typeof paymentId === "string" && /^[0-9a-f-]{36}-[12]$/.test(paymentId)
    && (decision === "approve" || decision === "reject") && typeof note === "string"
    && (decision === "reject" || (typeof amount === "string" && /^[0-9]{1,14}$/.test(amount)));
  const reviewed = valid ? await reviewSitesPayment(session.db, session.account.userId, {
    paymentId, decision, note, amount: decision === "reject" ? 0 : Number(amount),
  }) : null;
  redirect(`/${locale}/workspace?review=${reviewed ? "ok" : "error"}`);
}

export async function saveDispatch(locale: string, data: FormData) {
  if (!isLocale(locale)) return redirect("/");
  const session = await currentSitesAccount();
  if (session.status !== "signed-in" || !["warehouse", "factory"].includes(session.account.role)) {
    return redirect(`/${locale}/403`);
  }
  const field = (name: string) => {
    const value = data.get(name);
    return typeof value === "string" ? value : "";
  };
  const saved = await advanceDispatch(session.db, session.account.userId, {
    id: field("id"), next: field("next"), carrier: field("carrier"), tracking: field("tracking"),
    arrival: field("arrival"), grams: Number(field("grams")), volume: Number(field("volume")),
  });
  redirect(`/${locale}/workspace?dispatch=${saved ? "ok" : "error"}`);
}

export async function saveCheckoutSettings(locale: string, form: FormData) {
  if (!isLocale(locale)) return redirect("/");
  const session = await currentSitesAccount();
  if (session.status !== "signed-in" || session.account.role !== "admin") return redirect(`/${locale}/403`);
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const country = field("country").toUpperCase();
  const enabled = field("enabled") === "on";
  const result = field("kind") === "market"
    ? await saveMarket(session.db, session.account.userId, {
      country, currency: field("currency"), rate: Number(field("rate")), date: field("date"), enabled,
    })
    : field("kind") === "account" ? await saveCollectionAccount(session.db, session.account.userId, {
      id: field("id"), country, label: field("label"), name: field("name"), number: field("number"), enabled,
    }) : null;
  redirect(`/${locale}/workspace?market=${result ? "ok" : "error"}`);
}
