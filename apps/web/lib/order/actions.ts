"use server";

import type { Locale } from "@/lib/i18n/config";

export type CheckoutActionResult = { ok: true; orderId: string } | { ok: false; error: string };
export async function checkoutAction(
  _locale: Locale,
  _previous: CheckoutActionResult,
  _form: FormData,
): Promise<CheckoutActionResult> {
  return { ok: false, error: "invalid_order" };
}
