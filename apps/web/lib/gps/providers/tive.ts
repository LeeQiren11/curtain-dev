import type { GpsProvider } from "../types";

/**
 * Tive 适配（T21）。
 * TODO(T21): 拿到供应商 API 文档与测试片后再实现。手册 13.1 明确：没有文档不要猜接口。
 */
export function createTiveProvider(): GpsProvider {
  const notReady = () => {
    throw new Error("gps_provider_not_implemented: tive");
  };
  return {
    name: "tive",
    validateTag: async () => notReady(),
    getLastPosition: async () => notReady(),
    getTrack: async () => notReady(),
    parseWebhook: async () => notReady(),
  };
}
