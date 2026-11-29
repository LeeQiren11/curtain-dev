import { beforeEach, describe, expect, it, vi } from "vitest";

const { from, dispatch, paymentQuery, orderQuery } = vi.hoisted(() => ({
  from: vi.fn(), dispatch: vi.fn(), paymentQuery: vi.fn(), orderQuery: vi.fn(),
}));
vi.mock("@/lib/env.server", () => ({ serverEnv: () => ({ PAYMENT_WEBHOOK_SECRET: "fixture-only" }) }));
vi.mock("@/lib/security/http", () => ({ unauthorized: () => new Response(null, { status: 401 }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from }) }));
vi.mock("@/lib/notify/dispatch", () => ({ dispatchPaymentNotification: dispatch }));

import { POST } from "@/app/api/webhooks/payment/route";

const submitted = "2026-11-29T10:00:00.123456+00:00";
const reviewed = "2026-11-29T10:01:00.000Z";
const order = { id: "test-order", order_no: "SO-TEST", customer_id: "test-customer", country_code: "VN" };
const payment = {
  id: "00000000-0000-4000-8000-000000000001", order_id: order.id,
  kind: "deposit", status: "approved", amount_local: 100, actual_amount: 100,
  submitted_at: submitted, reviewed_at: reviewed,
};

function request(record = payment, previous = "submitted", secret = "fixture-only") {
  return new Request("http://localhost/api/webhooks/payment", {
    method: "POST",
    headers: { "x-webhook-secret": secret },
    body: JSON.stringify({ type: "UPDATE", schema: "public", table: "payments", record, old_record: { status: previous } }),
  });
}

describe("T11 payment webhook (no external calls)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    paymentQuery.mockResolvedValue({ data: payment, error: null });
    orderQuery.mockResolvedValue({ data: order, error: null });
    from.mockImplementation((table: string) => ({ select: () => ({ eq: () => ({
      maybeSingle: table === "payments" ? paymentQuery : undefined,
      single: table === "orders" ? orderQuery : undefined,
    }) }) }));
  });

  it("rejects an unauthenticated request before reading payment data", async () => {
    expect((await POST(request(payment, "submitted", "incorrect"))).status).toBe(401);
    expect(from).not.toHaveBeenCalled();
  });

  it("dispatches the database-confirmed deposit as payment approval, not full settlement", async () => {
    expect((await POST(request())).status).toBe(200);
    expect(dispatch).toHaveBeenCalledOnce();
    expect(dispatch).toHaveBeenCalledWith(payment, order, "payment_approved");
  });

  it("skips same-state and outdated events without sending mail", async () => {
    expect(await (await POST(request(payment, "approved"))).json()).toEqual({ ok: true, skipped: true });
    expect(from).not.toHaveBeenCalled();
    paymentQuery.mockResolvedValue({ data: { ...payment, status: "partial" }, error: null });
    expect(await (await POST(request())).json()).toEqual({ ok: true, skipped: true });
    expect(dispatch).not.toHaveBeenCalled();
  });

  it("returns a failure if delivery fails instead of acknowledging success", async () => {
    dispatch.mockRejectedValue(new Error("fixture delivery failure"));
    const response = await POST(request());
    expect(response.status).toBe(502);
    expect(await response.json()).toEqual({ ok: false, error: "notification_failed" });
  });
});
