import { describe, expect, it } from "vitest";
import { isUsableAccount, usableCountries, type AccountRow } from "@/lib/payments/accounts";

function account(overrides: Partial<AccountRow> = {}): AccountRow {
  return {
    country_code: "VN",
    type: "bank",
    account_name: "CONG TY TNHH ABC",
    account_no: "0123456789",
    qr_image_url: null,
    details: { bank: "Vietcombank" },
    ...overrides,
  };
}

describe("isUsableAccount", () => {
  it("真实银行账户可用", () => {
    expect(isUsableAccount(account())).toBe(true);
  });

  it("种子占位账户不可用（这就是不开门也会打到假账号的原因）", () => {
    expect(
      isUsableAccount(
        account({ account_name: "PLACEHOLDER", account_no: "000000000", details: { bank: "TODO Q3" } }),
      ),
    ).toBe(false);
  });

  it("户名或账号缺失不可用", () => {
    expect(isUsableAccount(account({ account_name: null }))).toBe(false);
    expect(isUsableAccount(account({ account_no: "  " }))).toBe(false);
  });

  it("纯零账号视为占位", () => {
    expect(isUsableAccount(account({ account_no: "000-000-000" }))).toBe(false);
  });

  it("二维码账户要求有图片地址", () => {
    expect(isUsableAccount(account({ type: "qr", qr_image_url: null }))).toBe(false);
    expect(isUsableAccount(account({ type: "qr", qr_image_url: "/qr/vietqr.png" }))).toBe(true);
  });

  it("details 里残留占位字样也不可用", () => {
    expect(isUsableAccount(account({ details: { bank: "Vietcombank", note: "TODO 等财务确认" } }))).toBe(false);
  });
});

describe("usableCountries", () => {
  it("只返回有可用账户的国家", () => {
    const rows: AccountRow[] = [
      account({ country_code: "VN" }),
      account({ country_code: "ID", account_name: "PLACEHOLDER", account_no: "000000000" }),
    ];
    const set = usableCountries(rows);
    expect([...set]).toEqual(["VN"]);
  });
});
