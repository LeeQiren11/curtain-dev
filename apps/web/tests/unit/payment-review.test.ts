import { describe, expect, it } from "vitest";
import { paymentTransition } from "@/lib/notify/payment-transition";
import { reconcilePayments, reviewAmount } from "@/lib/finance/payment-summary";

const due = { amount_local: 100, actual_amount: 0, status: "pending", reviewed_by: null } as const;

describe("T11 payment review", () => {
  it("notifies only for real review transitions", () => {
    expect(paymentTransition("pending", "submitted")).toBe("payment_submitted");
    expect(paymentTransition("partial", "submitted")).toBe("payment_submitted");
    expect(paymentTransition("submitted", "approved")).toBe("payment_approved");
    expect(paymentTransition("submitted", "partial")).toBe("payment_partial");
    expect(paymentTransition("submitted", "rejected")).toBe("payment_rejected");
    expect(paymentTransition("submitted", "submitted")).toBeNull();
    expect(paymentTransition(undefined, "approved")).toBeNull();
    expect(paymentTransition("pending", "approved")).toBeNull();
  });

  it("does not report staged amounts as confirmed or invent missing balances", () => {
    expect(reconcilePayments([{ ...due, status: "submitted", reviewed_by: "finance", actual_amount: 101 }])).toBeNull();
    expect(reconcilePayments([])).toBeNull();
  });

  it("does not apply a deposit overpayment to the balance", () => {
    expect(reconcilePayments([{ ...due, status: "approved", actual_amount: 105 }, due])).toEqual({ received: 105, outstanding: 100 });
    expect(reconcilePayments([{ ...due, status: "partial", actual_amount: 99.99 }])).toEqual({ received: 99.99, outstanding: 0.01 });
    expect(reconcilePayments([{ ...due, status: "submitted", actual_amount: 50 }])).toEqual({ received: 50, outstanding: 50 });
  });

  it("validates decimal amounts without accepting notation or non-finite values", () => {
    expect(reviewAmount("1.25")).toBe(1.25);
    expect(reviewAmount("0")).toBe(0);
    for (const value of ["-1", "NaN", "Infinity", "1e3", "1.001", "10000000000000000"]) expect(reviewAmount(value)).toBeNull();
  });
});
