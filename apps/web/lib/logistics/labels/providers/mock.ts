import type { LabelProvider, LabelRequest, LabelResult } from "../types";

/**
 * mock 面单供应商：本地开发与联调用，不产生任何外部请求。
 *
 * 行为刻意可预测：
 *   - 运单号由 bizId + carrier 哈希得出，同一请求永远同一单号（便于断言幂等）；
 *   - privacy 请求一律"已脱敏"，方便前端把隐私分支跑通；
 *   - 面单数据是一段占位 base64，不是真实 PDF。
 */
function hash(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h >>> 0).toString(36).toUpperCase().padStart(8, "0").slice(0, 8);
}

export function createMockLabelProvider(): LabelProvider {
  return {
    name: "mock",
    isConfigured: () => true,
    capabilities: () => ({ privacy: true, cloudPrint: false }),
    async createLabel(req: LabelRequest): Promise<LabelResult> {
      const trackingNo = `MOCK${hash(`${req.bizId}:${req.carrier}`)}`;
      return {
        trackingNo,
        label: { kind: "base64", data: "TUlDSy1MQUJFTA==", mime: "application/pdf" },
        privacyApplied: Boolean(req.privacy),
        carrier: req.carrier,
        provider: "mock",
      };
    },
    async cancelLabel() {
      return;
    },
  };
}
