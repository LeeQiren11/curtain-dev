import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ session: vi.fn(), rpc: vi.fn(), refresh: vi.fn(), client: vi.fn() }));
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.session }));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }));
vi.mock("@/lib/rpc", () => ({ callRpc: mocks.rpc }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.refresh }));
import { reviewPaymentAction } from "@/lib/finance/review-actions";

const id = "00000000-0000-4000-8000-000000000001";
function form(fields: Record<string, string> = {}) {
  const data = new FormData();
  for (const [key, value] of Object.entries({ paymentId: id, decision: "approve", actualAmount: "50", ...fields })) data.set(key, value);
  return data;
}
const initial = { ok: true } as const;

describe("T11 finance review action (isolated)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ role: "finance" });
    mocks.client.mockResolvedValue({});
    mocks.rpc.mockResolvedValue({ ok: true, data: { ok: true, status: "approved" } });
  });

  it("rejects anonymous and non-finance roles before database access", async () => {
    for (const role of [null, "customer", "factory", "warehouse", "cs", "cs_lead"]) {
      mocks.session.mockResolvedValue(role ? { role } : null);
      expect(await reviewPaymentAction(initial, form())).toEqual({ ok: false, code: "forbidden" });
    }
    expect(mocks.rpc).not.toHaveBeenCalled();
    expect(mocks.client).not.toHaveBeenCalled();
  });

  it("rejects invalid ids, empty rejection reasons and unsafe monetary values", async () => {
    const cases: Record<string, string>[] = [
      { paymentId: "invalid" }, { decision: "delete" }, { decision: "reject", reason: " " },
      { actualAmount: "" }, { actualAmount: "-1" }, { actualAmount: "Infinity" },
      { actualAmount: "1e2" }, { actualAmount: "50.001" }, { feeAmount: "-1" },
    ];
    for (const fields of cases) expect((await reviewPaymentAction(initial, form(fields))).ok).toBe(false);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("passes only review fields and interprets the entered amount as this instalment", async () => {
    await reviewPaymentAction(initial, form({ actualAmount: "25.10", price: "1", role: "admin" }));
    expect(mocks.rpc).toHaveBeenCalledWith({}, "fn_review_payment", {
      p_payment_id: id, p_decision: "approve", p_actual_amount: 25.1,
    });
    expect(mocks.refresh).toHaveBeenCalledTimes(3);
  });

  it("refreshes after staging and preserves needs_admin_approval", async () => {
    mocks.rpc.mockResolvedValue({ ok: true, data: { ok: false, code: "needs_admin_approval" } });
    expect(await reviewPaymentAction(initial, form())).toEqual({ ok: false, code: "needs_admin_approval" });
    expect(mocks.refresh).toHaveBeenCalledTimes(3);
  });

  it("allows admin to retain staged amounts, without sending a new increment", async () => {
    mocks.session.mockResolvedValue({ role: "admin" });
    await reviewPaymentAction(initial, form({ actualAmount: "" }));
    expect(mocks.rpc).toHaveBeenCalledWith({}, "fn_review_payment", { p_payment_id: id, p_decision: "approve" });
  });

  it("does not report success on database denial or malformed response", async () => {
    mocks.rpc.mockResolvedValue({ ok: false, code: "awaiting_admin_approval" });
    expect((await reviewPaymentAction(initial, form())).ok).toBe(false);
    mocks.rpc.mockResolvedValue({ ok: true, data: {} });
    expect((await reviewPaymentAction(initial, form())).ok).toBe(false);
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});
