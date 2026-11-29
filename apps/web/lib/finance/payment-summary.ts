import type { Tables } from "@/lib/supabase/database.types";

export function reviewAmount(value: string): number | null {
  if (!/^\d{1,13}(\.\d{1,2})?$/.test(value)) return null;
  return Number(value);
}

type Payment = Pick<Tables<"payments">, "amount_local" | "actual_amount" | "status" | "reviewed_by">;

export function reconcilePayments(payments: readonly Payment[]) {
  // A staged amount overwrites the cumulative total; the row cannot distinguish previously confirmed funds.
  if (!payments.length || payments.some((p) => p.status === "submitted" && p.reviewed_by !== null)) return null;
  let received = 0;
  let outstanding = 0;
  for (const p of payments) {
    const actual = Math.round(p.actual_amount * 100);
    const due = Math.round(p.amount_local * 100);
    received += actual;
    outstanding += Math.max(0, due - actual);
  }
  return { received: received / 100, outstanding: outstanding / 100 };
}
