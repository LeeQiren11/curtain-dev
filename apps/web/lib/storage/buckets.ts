/**
 * 存储桶（14.4）。名称与迁移 0001_base.sql 中创建的桶一致。
 * 公开桶：产品图、厂家图；私有桶：付款凭证、验收照片、报关单证、工厂发货照片、GPS 贴片照片。
 * 私有桶只能通过服务端生成的有时效签名链接访问。
 */
export const BUCKETS = {
  productImages: { id: "product-images", public: true },
  factoryImages: { id: "factory-images", public: true },
  paymentProofs: { id: "payment-proofs", public: false },
  receiptPhotos: { id: "receipt-photos", public: false },
  shippingPhotos: { id: "shipping-photos", public: false },
  customsDocs: { id: "customs-docs", public: false },
} as const;
export type BucketKey = keyof typeof BUCKETS;

export const UPLOAD_MAX_BYTES = 10 * 1024 * 1024; // 10 MB（14.4）
export const UPLOAD_MIME_WHITELIST = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const SIGNED_URL_TTL_SECONDS = 300;
