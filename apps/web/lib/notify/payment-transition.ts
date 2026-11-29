export type PaymentTransition = "payment_submitted" | "payment_approved" | "payment_partial" | "payment_rejected";

export function paymentTransition(before: unknown, after: unknown): PaymentTransition | null {
  if (after === "submitted" && (before === "pending" || before === "rejected" || before === "partial")) return "payment_submitted";
  if (before !== "submitted") return null;
  switch (after) {
    case "approved": return "payment_approved";
    case "partial": return "payment_partial";
    case "rejected": return "payment_rejected";
    default: return null;
  }
}
