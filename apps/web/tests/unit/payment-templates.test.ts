import { describe, expect, it } from "vitest";
import { paymentEmail } from "@/lib/notify/templates/payment";

const context = {
  orderNo: "SO-TEST", referenceCode: "PAY-TEST", amount: "100 USD", currency: "USD",
  confirmedAmount: "50 USD", difference: "50 USD", rejectReason: "Please replace the blurred image",
};

describe("T11 four-language payment templates", () => {
  for (const locale of ["en", "zh", "vi", "id"]) {
    it(`${locale}: submitted includes reconciliation identifiers and does not confirm receipt`, () => {
      const mail = paymentEmail("payment_submitted", locale, context);
      expect(mail.text).toContain(context.orderNo);
      expect(mail.text).toContain(context.referenceCode);
      expect(mail.text).toContain(context.amount);
      expect(mail.text).not.toMatch(/已到账|已确认到账|has been confirmed|đã được xác nhận|telah dikonfirmasi/i);
    });
    it(`${locale}: partial includes confirmed funds and remaining difference`, () => {
      const mail = paymentEmail("payment_partial", locale, context);
      expect(mail.text).toContain(context.orderNo);
      expect(mail.text).toContain(context.confirmedAmount);
      expect(mail.text).toContain(context.difference);
      expect(mail.text).not.toMatch(/已到账|已付清|fully paid|thanh toán đủ|lunas/i);
    });
    it(`${locale}: rejection includes the submitted reason`, () => {
      expect(paymentEmail("payment_rejected", locale, context).text).toContain(context.rejectReason);
    });
  }
  it("falls back to English for unsupported locales", () => {
    expect(paymentEmail("payment_submitted", "xx", context)).toEqual(paymentEmail("payment_submitted", "en", context));
  });
});
