/**
 * 付款方式与在线支付渠道目录（前后台共用，不含任何密钥）。
 *
 * 付款方式（method）是客户看到的选项；渠道（provider）是实际收钱的支付公司。
 * 一个付款方式可以由多个渠道提供，后台为每个渠道勾选它负责的方式；
 * 同一方式有多个渠道启用时，按后台排序取第一个。
 */

export const METHODS = [
  "card", "apple_pay", "google_pay", "alipay", "wechat_pay",
  "gopay", "ovo", "dana", "shopeepay", "qris", "grabpay",
  "momo", "zalopay",
] as const;
export type OnlineMethod = (typeof METHODS)[number];
export type PaymentMethod = OnlineMethod | "bank_transfer";

export const PROVIDERS = ["stripe", "xendit", "momo", "zalopay", "antom"] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export type ProviderSpec = {
  id: ProviderId;
  name: string;
  /** 该渠道能提供的付款方式 */
  methods: OnlineMethod[];
  /** 后台需要填写的非机密字段 */
  publicFields: string[];
  /** 后台需要填写的密钥字段（保存后不回显） */
  secretFields: string[];
  /** 开户 / 获取密钥的地址 */
  signupUrl: string;
  keysUrl: string;
};

export const PROVIDER_SPECS: Record<ProviderId, ProviderSpec> = {
  stripe: {
    id: "stripe", name: "Stripe",
    methods: ["card", "apple_pay", "google_pay", "alipay", "wechat_pay", "grabpay", "gopay"],
    publicFields: [],
    secretFields: ["secret_key", "webhook_secret"],
    signupUrl: "https://dashboard.stripe.com/register",
    keysUrl: "https://dashboard.stripe.com/apikeys",
  },
  xendit: {
    id: "xendit", name: "Xendit",
    methods: ["gopay", "ovo", "dana", "shopeepay", "qris", "card"],
    publicFields: [],
    secretFields: ["secret_key", "callback_token"],
    signupUrl: "https://dashboard.xendit.co/register",
    keysUrl: "https://dashboard.xendit.co/settings/developers",
  },
  momo: {
    id: "momo", name: "MoMo",
    methods: ["momo"],
    publicFields: ["partner_code"],
    secretFields: ["access_key", "secret_key"],
    signupUrl: "https://business.momo.vn/",
    keysUrl: "https://business.momo.vn/",
  },
  zalopay: {
    id: "zalopay", name: "ZaloPay",
    methods: ["zalopay"],
    publicFields: ["app_id"],
    secretFields: ["key1", "key2"],
    signupUrl: "https://mc.zalopay.vn/",
    keysUrl: "https://mc.zalopay.vn/",
  },
  antom: {
    id: "antom", name: "Antom (Alipay+)",
    methods: ["card", "apple_pay", "google_pay", "alipay", "gopay", "dana", "shopeepay", "momo", "zalopay"],
    publicFields: ["client_id", "antom_public_key", "domain"],
    secretFields: ["private_key"],
    signupUrl: "https://www.antom.com/",
    keysUrl: "https://dashboard.alipay.com/global-payments/home",
  },
};

export function isProvider(v: string): v is ProviderId {
  return (PROVIDERS as readonly string[]).includes(v);
}

export function isOnlineMethod(v: string): v is OnlineMethod {
  return (METHODS as readonly string[]).includes(v);
}

/** 手续费：含税应付金额 × 百分比 + 固定金额（USD），两位小数 */
export function methodFeeUsd(baseUsd: number, feePercent: number, feeFixedUsd: number): number {
  return Math.round((baseUsd * feePercent + feeFixedUsd) * 100) / 100;
}

/** 网关以最小货币单位计价时的换算（VND 等零小数币种不乘 100） */
const ZERO_DECIMAL = new Set(["VND", "JPY", "KRW", "CLP", "PYG", "UGX", "XAF", "XOF"]);
export function toMinorUnits(amount: number, currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? Math.round(amount) : Math.round(amount * 100);
}
export function fromMinorUnits(amount: number, currency: string): number {
  return ZERO_DECIMAL.has(currency.toUpperCase()) ? amount : amount / 100;
}
