import "server-only";
import { serverEnv } from "@/lib/env.server";
import { createMockProvider } from "./providers/mock";
import { createTiveProvider } from "./providers/tive";
import { createKuaihuoyunProvider } from "./providers/kuaihuoyun";
import type { GpsProvider } from "./types";

export type { GpsPoint, GpsProvider, GpsSource } from "./types";

/** 通过 GPS_PROVIDER 切换供应商；业务代码零改动（13.7 用例 5）。 */
export function getGpsProvider(): GpsProvider {
  const env = serverEnv();
  switch (env.GPS_PROVIDER) {
    case "tive":
      return createTiveProvider();
    case "kuaihuoyun": {
      const appid = env.KHY_APPID;
      const secret = env.KHY_SECRET;
      if (!appid || !secret) {
        // 缺凭证时不要在每次请求里打真实网关：直接给出可诊断的错误
        const notConfigured = () => {
          throw new Error("gps_provider_not_configured: kuaihuoyun 需要 KHY_APPID 与 KHY_SECRET");
        };
        return {
          name: "kuaihuoyun",
          validateTag: async () => notConfigured(),
          activate: async () => notConfigured(),
          getLastPosition: async () => notConfigured(),
          getTrack: async () => notConfigured(),
          parseWebhook: async () => notConfigured(),
        };
      }
      return createKuaihuoyunProvider({
        appid,
        secret,
        baseUrl: env.KHY_BASE_URL ?? "https://tosb-gateway.wlhyos.com/tosb/",
      });
    }
    case "mock":
    default:
      return createMockProvider(env.GPS_WEBHOOK_SECRET);
  }
}
