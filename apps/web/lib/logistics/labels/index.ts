import "server-only";
import { serverEnv } from "@/lib/env.server";
import { createMockLabelProvider } from "./providers/mock";
import { createKuaidi100Provider } from "./providers/kuaidi100";
import type { LabelProvider } from "./types";

export type { CarrierCode, LabelProvider, LabelRequest, LabelResult, Recipient, Sender } from "./types";
export { maskRecipient } from "./types";

/**
 * 按 LABEL_PROVIDER 选择面单供应商。
 *
 * 未配置凭证时不抛错、不崩页，而是返回一个"未开通"的实现：
 * 页面据此显示「快递面单未开通，请联系管理员」，
 * 而不是让仓库点一下就 500——发货流程被一个配置问题整段卡死是最难排查的故障。
 */
export function getLabelProvider(): LabelProvider {
  const env = serverEnv();

  if (env.LABEL_PROVIDER === "kuaidi100") {
    const provider = createKuaidi100Provider({
      key: env.KUAIDI100_KEY ?? "",
      customer: env.KUAIDI100_CUSTOMER ?? "",
      secret: env.KUAIDI100_SECRET ?? "",
    });
    if (provider.isConfigured()) return provider;

    return {
      name: "kuaidi100",
      isConfigured: () => false,
      capabilities: () => ({ privacy: false, cloudPrint: false }),
      async createLabel() {
        throw new Error("label_provider_not_configured: kuaidi100 需要 KUAIDI100_KEY / KUAIDI100_CUSTOMER / KUAIDI100_SECRET");
      },
    };
  }

  return createMockLabelProvider();
}
