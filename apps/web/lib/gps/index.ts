import "server-only";
import { serverEnv } from "@/lib/env.server";
import { createMockProvider } from "./providers/mock";
import { createTiveProvider } from "./providers/tive";
import type { GpsProvider } from "./types";

export type { GpsPoint, GpsProvider, GpsSource } from "./types";

/** 通过 GPS_PROVIDER 切换供应商；业务代码零改动（13.7 用例 5）。 */
export function getGpsProvider(): GpsProvider {
  const env = serverEnv();
  switch (env.GPS_PROVIDER) {
    case "tive":
      return createTiveProvider();
    case "mock":
    default:
      return createMockProvider(env.GPS_WEBHOOK_SECRET);
  }
}
