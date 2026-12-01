import type { LabelProvider, LabelResult } from "../types";

/**
 * 快递100 聚合面单适配（首选方案）。
 *
 * 为什么选它：官方明确支持「无需月结账号，直接使用平台聚合运力，按单计费，预充值」，
 * 起步阶段不必逐家去谈极兔/顺丰/德邦/中通的月结账号；后续量大了再绑自有月结账号。
 *
 * 已确认的公开信息：
 *   - 一次对接覆盖 50+ 快递公司；
 *   - 支持三种打印模式：只下单不打印 / 生成图片本地打印 / 调用云打印设备；
 *   - 支持「网点月结账号」与「平台授权面单」双模式；
 *   - 隐私面单取决于具体快递商能力，聚合平台只做转发。
 *
 * 未实现（缺正式文档与测试账号，按手册 13.1「没有文档不要猜接口」）：
 *   - 取号接口的确切路径与签名算法（官方文档：https://api.kuaidi100.com/）
 *   - 面单模板参数与云打印设备绑定方式
 *   - 各快递商的 carrier 编码对照表
 * 拿到账号与文档后，只需实现下面的 createLabel，其余代码不用动。
 */

export type Kuaidi100Config = {
  /** 快递100 分配的授权 key */
  key: string;
  /** 快递100 分配的 customer（商户编码） */
  customer: string;
  /** 接口密钥，用于签名；与 key/customer 一起由后台下发 */
  secret: string;
  /** 默认发货地址（网点/仓库），部分快递商要求 */
  baseUrl?: string;
};

export function createKuaidi100Provider(config: Kuaidi100Config): LabelProvider {
  const notDocumented = (what: string) => {
    throw new Error(`label_provider_not_implemented: kuaidi100_${what}（缺接口文档与测试账号）`);
  };

  return {
    name: "kuaidi100",
    isConfigured: () => Boolean(config.key && config.customer && config.secret),
    capabilities: () => ({ privacy: true, cloudPrint: true }),
    async createLabel(): Promise<LabelResult> {
      return notDocumented("create_label");
    },
    async cancelLabel() {
      return notDocumented("cancel_label");
    },
  };
}
