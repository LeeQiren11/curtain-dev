import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ session: vi.fn(), sign: vi.fn(), from: vi.fn(), storage: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth/session", () => ({ getSession: mocks.session }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ storage: { from: mocks.storage } }) }));
import { signPaymentProof } from "@/lib/storage/signed";

describe("T11 proof URL signing guard", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.session.mockResolvedValue({ role: "finance" });
    mocks.sign.mockResolvedValue({ data: { signedUrl: "https://fixture.invalid/short-lived" }, error: null });
    mocks.storage.mockReturnValue({ createSignedUrl: mocks.sign });
  });
  it("only finance or admin may obtain signed proofs", async () => {
    for (const role of [null, "customer", "factory", "warehouse", "cs", "cs_lead"]) {
      mocks.session.mockResolvedValue(role ? { role } : null);
      expect(await signPaymentProof("fixture/proof.png")).toBeNull();
    }
    expect(mocks.storage).not.toHaveBeenCalled();
  });
  it("uses the fixed private bucket and a five-minute expiry", async () => {
    expect(await signPaymentProof("fixture/proof.png")).toBe("https://fixture.invalid/short-lived");
    expect(mocks.storage).toHaveBeenCalledWith("payment-proofs");
    expect(mocks.sign).toHaveBeenCalledWith("fixture/proof.png", 300);
  });
  it("does not accept external URLs or traversal paths", async () => {
    for (const path of ["", "../proof.png", "fixture/../proof.png", "https://untrusted.invalid/proof", "/absolute", "fixture\\proof.png"]) {
      expect(await signPaymentProof(path)).toBeNull();
    }
    expect(mocks.storage).not.toHaveBeenCalled();
  });
  it("does not expose storage errors or private addresses in error messages", async () => {
    mocks.sign.mockResolvedValue({ data: null, error: { message: "private fixture" } });
    expect(await signPaymentProof("fixture/proof.png")).toBeNull();
  });
});
