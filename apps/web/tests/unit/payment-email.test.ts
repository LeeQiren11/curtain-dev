import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ env: vi.fn(), fetch: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/env.server", () => ({ serverEnv: mocks.env }));
import { sendEmail } from "@/lib/notify/email";

describe("T11 email transport (no external delivery)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("fetch", mocks.fetch);
    mocks.env.mockReturnValue({ RESEND_API_KEY: "fixture-key", MAIL_FROM: "fixture@example.invalid" });
    mocks.fetch.mockResolvedValue({ ok: true });
  });
  it("sends a repeatable idempotency key in the HTTP header, not in the email body", async () => {
    await sendEmail({ to: "recipient@example.invalid", subject: "fixture", text: "fixture" }, "payment/fixture/event");
    const [url, options] = mocks.fetch.mock.calls[0]!;
    expect(url).toBe("https://api.resend.com/emails");
    expect(options.headers["Idempotency-Key"]).toBe("payment/fixture/event");
    expect(JSON.parse(options.body)).not.toHaveProperty("idempotencyKey");
  });
  it("fails before making a request when the verified sender is missing", async () => {
    mocks.env.mockReturnValue({ RESEND_API_KEY: "fixture-key" });
    await expect(sendEmail({ to: "recipient@example.invalid", subject: "fixture" })).rejects.toThrow("email_sender_not_configured");
    expect(mocks.fetch).not.toHaveBeenCalled();
  });
  it("propagates delivery failure without exposing provider response or credentials", async () => {
    mocks.fetch.mockResolvedValue({ ok: false, status: 429 });
    await expect(sendEmail({ to: "recipient@example.invalid", subject: "fixture" })).rejects.toThrow("email_send_failed: 429");
  });
});
