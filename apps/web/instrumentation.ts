import { assertProductionEnv, productionEnvWarnings } from "@/lib/env.rules";

/**
 * 服务启动时执行一次（Next.js instrumentation）。
 * 生产环境配置不完整时直接拒绝启动（核对报告 A2、A5、A7），而不是带着错误配置运行。
 */
export function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  assertProductionEnv(process.env);
  for (const w of productionEnvWarnings(process.env)) {
    console.warn(`[env] ${w}`);
  }
}
