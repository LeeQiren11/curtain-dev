import "server-only";

/**
 * XTransfer 收款适配层（预留接口）。
 *
 * 流程：客服审核订单通过 → 服务端调用 createCollection() → 把结果连同所选收款账户交给
 * 数据库函数 fn_cs_review_order，由数据库写入订单的 payment_instructions（金额与付款备注码
 * 一律取自 payments 表，不信任这里返回的金额）。
 *
 * 当前模式（XTRANSFER_MODE 未设或为 manual）：
 *   管理员在后台“收款账户”里录入 XTransfer 提供的收款账户 / 收款码（details.provider = xtransfer），
 *   客服审核时选一个账户，系统把账户信息与订单一起生成给客户。不调用任何外部接口。
 *
 * 接入 API 时（XTRANSFER_MODE=api）：
 *   在下面 createViaApi() 中按 XTransfer 提供的商户接口文档实现“为订单创建收款单/收款链接”，
 *   返回 externalId、payUrl、qrImageUrl 等。所需密钥用 `wrangler secret put` 设置：
 *   XTRANSFER_API_BASE、XTRANSFER_API_KEY、XTRANSFER_MERCHANT_ID、XTRANSFER_WEBHOOK_SECRET。
 *   到账通知走 /api/webhooks/xtransfer；按手册 9.5，自动通知只做“建议匹配”，
 *   仍需财务在后台确认，不会绕过人工审核。
 */

export type CollectionInput = {
  orderNo: string;
  countryCode: string;
  currency: string;
  /** 付款单（首付或全款）的付款备注码，客户转账时填入备注 */
  referenceCode: string;
  amountLocal: number;
};

export type CollectionResult = {
  mode: "manual" | "api";
  provider: "xtransfer";
  externalId?: string;
  payUrl?: string;
  qrImageUrl?: string;
  expiresAt?: string;
};

export type XTransferMode = "manual" | "api";

export function xtransferMode(): XTransferMode {
  return process.env.XTRANSFER_MODE === "api" ? "api" : "manual";
}

/** 是否已配置 API 所需密钥（只检查是否存在，不输出值） */
export function xtransferApiConfigured(): boolean {
  return Boolean(process.env.XTRANSFER_API_BASE && process.env.XTRANSFER_API_KEY && process.env.XTRANSFER_MERCHANT_ID);
}

export async function createCollection(input: CollectionInput): Promise<CollectionResult> {
  if (xtransferMode() === "api" && xtransferApiConfigured()) {
    return createViaApi(input);
  }
  return { mode: "manual", provider: "xtransfer" };
}

// TODO(question)：XTransfer 商户 API 文档与沙箱账号由负责人向 XTransfer 申请后再实现。
// 在此之前即使设置了 XTRANSFER_MODE=api 也会安全地退回 manual，不会报错或伪造收款链接。
async function createViaApi(input: CollectionInput): Promise<CollectionResult> {
  void input;
  return { mode: "manual", provider: "xtransfer" };
}
