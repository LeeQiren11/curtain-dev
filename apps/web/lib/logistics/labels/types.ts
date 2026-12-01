/**
 * 电子面单适配层。
 *
 * 业务背景（负责人 2026-12-02）：不自研打单，也不逐家对接快递公司，
 * 而是对接一家聚合平台（快递100 / 快递鸟这类），由它统一转分发到极兔、顺丰、德邦、中通等。
 *
 * 为什么是聚合而不是直连：
 *   直连 N 家 = N 套签名 + N 套字段字典 + N 套错误码，维护成本会超过业务代码本身；
 *   聚合平台一次对接，新增快递商由平台侧维护。
 *
 * 与 lib/gps/types.ts 同一套路：业务代码只依赖这里，换供应商零改动。
 */

/** 收件信息。与 orders.consignee 同构，单独定义避免业务层直接依赖订单结构。 */
export type Recipient = {
  name: string;
  phone: string;
  address: string;
  city: string;
  postal_code?: string;
  tax_id?: string;
};

export type Sender = {
  name: string;
  phone: string;
  address: string;
  city: string;
  /** 网点/月结账号所属的寄件地编码，聚合平台通常要求 */
  area_code?: string;
};

export type CarrierCode = "jtexpress" | "sfexpress" | "debangkuaidi" | "zhongtong" | "yuantong" | "yunda" | "ems";

export type LabelRequest = {
  /** 我方单号，用于幂等与回查（建议用 parcels.label_no 或 order_no） */
  bizId: string;
  carrier: CarrierCode;
  recipient: Recipient;
  sender: Sender;
  weightKg?: number;
  /** 商品简述，部分快递商必填 */
  goodsName?: string;
  /**
   * 是否申请隐私面单：收件人姓名/电话在面单上脱敏。
   * 依赖快递商能力，聚合平台不支持时会降级为普通面单并在返回里标明。
   */
  privacy?: boolean;
};

export type LabelResult = {
  /** 运单号 */
  trackingNo: string;
  /** 面单数据：PDF/图片的 base64，或云打印任务号（取决于打印模式） */
  label: { kind: "base64"; data: string; mime: string } | { kind: "cloud"; taskId: string };
  /** 实际是否脱敏成功——不能假定请求了隐私面单就一定生效 */
  privacyApplied: boolean;
  carrier: CarrierCode;
  provider: string;
};

export type LabelProvider = {
  name: string;
  /** 该供应商当前是否具备可用凭证；false 时调用方应提示"未开通"而不是报错崩页 */
  isConfigured(): boolean;
  /** 能力声明：UI 据此决定是否显示"隐私面单"开关、是否走云打印 */
  capabilities(): { privacy: boolean; cloudPrint: boolean };
  createLabel(req: LabelRequest): Promise<LabelResult>;
  /** 取消/作废面单（部分快递商支持） */
  cancelLabel?(trackingNo: string): Promise<void>;
};

/**
 * 展示用脱敏：仓库屏幕、日志、通知里只出现这个。
 * 与"隐私面单"是两件事——这里管的是我们自己的界面，面单由快递商负责。
 */
export function maskRecipient(r: Recipient): Recipient {
  const name = r.name.trim();
  const phone = r.phone.trim();
  const maskedName = name.length <= 1 ? name : name[0] + "*".repeat(Math.min(name.length - 1, 3));
  const maskedPhone =
    phone.length <= 4 ? "****" : phone.slice(0, 3) + "*".repeat(Math.max(0, phone.length - 7)) + phone.slice(-4);
  return { ...r, name: maskedName, phone: maskedPhone, address: r.address };
}
