import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ from: vi.fn(), user: vi.fn(), send: vi.fn(), result: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: mocks.from, auth: { admin: { getUserById: mocks.user } } }) }));
vi.mock("@/lib/env.server", () => ({ appBaseUrl: () => "https://fixture.invalid" }));
vi.mock("@/lib/notify/email", () => ({ sendEmail: mocks.send }));
import { dispatchPaymentNotification } from "@/lib/notify/dispatch";
const payment = {
  id: "fixture-payment", submitted_at: "2026-11-29T10:00:00Z", reviewed_at: "2026-11-29T10:01:00Z",
  amount_local: 100, currency: "USD", reference_code: "PAY-TEST", reject_reason: null, actual_amount: 100,
};
const order = { id: "fixture-order", order_no: "SO-TEST", customer_id: "fixture-customer", country_code: "VN" };

describe("T11 notification dispatch isolated regression", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    const chain: Record<string, unknown> = {};
    for (const name of ["select", "eq", "in", "contains"]) chain[name] = vi.fn(() => chain);
    chain.maybeSingle = vi.fn(async () => ({ data: { id: order.customer_id, locale: "vi", is_active: true }, error: null }));
    chain.then = (resolve: (value: unknown) => unknown) => Promise.resolve(mocks.result()).then(resolve);
    mocks.result.mockReturnValue({ data: [{ id: "fixture-finance", locale: "zh" }], error: null });
    mocks.from.mockReturnValue(chain);
    mocks.user.mockResolvedValue({ data: { user: { email: "recipient@example.invalid", email_confirmed_at: "2026-01-01" } }, error: null });
  });
  it("uses stable per-recipient keys for retries but different keys for resubmission", async () => {
    await dispatchPaymentNotification(payment, order, "payment_submitted");
    await dispatchPaymentNotification(payment, order, "payment_submitted");
    expect(mocks.send.mock.calls[0]![1]).toBe(mocks.send.mock.calls[1]![1]);
    await dispatchPaymentNotification({ ...payment, submitted_at: "2026-11-29T11:00:00Z" }, order, "payment_submitted");
    expect(mocks.send.mock.calls[2]![1]).not.toBe(mocks.send.mock.calls[0]![1]);
    expect(mocks.send.mock.calls[0]![0].text).toContain("/zh/finance/payments");
  });
  it("sends partial notices in the customer language with a supplement-payment entry", async () => {
    await dispatchPaymentNotification({ ...payment, actual_amount: 50 }, order, "payment_partial");
    expect(mocks.user).toHaveBeenCalledWith(order.customer_id);
    expect(mocks.send.mock.calls[0]![0].text).toContain(`/vi/orders/${order.id}`);
    expect(mocks.send.mock.calls[0]![0].text).toContain("50.00 USD");
  });
  it("propagates email failures to allow the caller to request retry", async () => {
    mocks.send.mockRejectedValue(new Error("fixture failure"));
    await expect(dispatchPaymentNotification(payment, order, "payment_submitted")).rejects.toThrow("fixture failure");
  });
  it("does not silently succeed when no finance recipient is configured", async () => {
    mocks.result.mockReturnValue({ data: [], error: null });
    await expect(dispatchPaymentNotification(payment, order, "payment_submitted")).rejects.toThrow("notification_recipient_missing");
    expect(mocks.send).not.toHaveBeenCalled();
  });
  it("does not silently succeed when every recipient email is unverified", async () => {
    mocks.user.mockResolvedValue({ data: { user: { email: "recipient@example.invalid", email_confirmed_at: null } }, error: null });
    await expect(dispatchPaymentNotification(payment, order, "payment_submitted")).rejects.toThrow("notification_recipient_missing");
    expect(mocks.send).not.toHaveBeenCalled();
  });
});
