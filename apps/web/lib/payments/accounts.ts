/**
 * 收款账户可用性判定（阶段 B 开门的必要条件）。
 *
 * 种子数据里 payment_accounts 的 account_name 是 'PLACEHOLDER'、details 里带 'TODO Q3'。
 * 如果直接开门，客户下单后会看到"户名 PLACEHOLDER / 账号 000000000"——打款必丢。
 * 因此：**只有通过这里判定的账户才算可用**，不可用的国家在下单页就不让选，
 * 客户最多浏览到"该地区暂未开放"，而不是拿到一个假账号去打款。
 *
 * 真实账户由《上线资料填写表》导入（scripts/import-onboarding-sheet.py），
 * 填了真实值之后自动变为可用，不需要改代码。
 */

export type AccountRow = {
  country_code: string;
  type: string;
  account_name: string | null;
  account_no: string | null;
  qr_image_url: string | null;
  details: unknown;
};

const PLACEHOLDER = /placeholder|todo|待填|示例|example|changeme|xxx/i;

function textOf(details: unknown): string {
  if (!details || typeof details !== "object") return "";
  return Object.values(details as Record<string, unknown>)
    .map((v) => (typeof v === "string" ? v : ""))
    .join(" ");
}

export function isUsableAccount(row: AccountRow): boolean {
  const name = (row.account_name ?? "").trim();
  const no = (row.account_no ?? "").trim();
  const details = textOf(row.details);

  if (PLACEHOLDER.test(name) || PLACEHOLDER.test(no) || PLACEHOLDER.test(details)) return false;

  if (row.type === "qr") {
    const qr = (row.qr_image_url ?? "").trim();
    return qr.length > 0 && !PLACEHOLDER.test(qr);
  }

  // 银行转账：必须有户名和账号，且账号不能是纯零（种子里的 000000000 就是占位）
  if (!name || !no) return false;
  if (/^0+$/.test(no.replace(/[\s-]/g, ""))) return false;
  return true;
}

/** 按国家过滤出"能收钱"的账户；用于下单页国家列表与付款页账户展示。 */
export function usableCountries(rows: AccountRow[]): Set<string> {
  return new Set(rows.filter(isUsableAccount).map((r) => r.country_code));
}
