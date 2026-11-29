/**
 * 生产环境配置校验规则（手册 14.1、14.4；核对报告 A2、A5、A7）。
 * 纯函数、不读 process.env，便于单元测试；由 instrumentation.ts 在服务启动时调用，
 * 也由用到这些变量的服务端代码在运行时再校验一次。
 * 只在 NODE_ENV=production 的运行阶段生效；next build（同样是 production）不检查，
 * 因为构建机上不放运行时密钥。
 */
export type EnvSource = Record<string, string | undefined>;

export type EnvProblem = { key: string; code: string };

function isLocalHost(url: string): boolean {
  try {
    const h = new URL(url).hostname;
    return h === "localhost" || h === "127.0.0.1" || h === "0.0.0.0" || h === "::1" || h === "[::1]";
  } catch {
    return true;
  }
}

/** 返回生产环境必须修正的配置项；空数组表示通过。 */
export function productionEnvProblems(env: EnvSource): EnvProblem[] {
  if (env.NODE_ENV !== "production" || env.NEXT_PHASE === "phase-production-build") return [];
  const problems: EnvProblem[] = [];
  const v = (k: string) => (env[k] ?? "").trim();

  // A7：邮件与回调链接依赖站点地址，生产环境不得为空或指向本机
  const base = v("APP_BASE_URL");
  if (!base) problems.push({ key: "APP_BASE_URL", code: "env_missing" });
  else if (isLocalHost(base)) problems.push({ key: "APP_BASE_URL", code: "env_localhost_in_production" });

  // A2：GPS_PROVIDER 在生产环境必须显式填写，不再静默回退 mock
  if (!v("GPS_PROVIDER")) problems.push({ key: "GPS_PROVIDER", code: "env_missing" });

  // A5：启用翻译（填了 DEEPSEEK_API_KEY）时必须同时设定每日上限，避免成本失控（Q8 数值待确认）
  if (v("DEEPSEEK_API_KEY") && !v("TRANSLATE_DAILY_LIMIT")) {
    problems.push({ key: "TRANSLATE_DAILY_LIMIT", code: "env_missing" });
  }
  return problems;
}

/** 生产环境仍使用 mock GPS 时给出提示（预发环境允许，正式生产应在 T21 后切换）。 */
export function productionEnvWarnings(env: EnvSource): string[] {
  if (env.NODE_ENV !== "production" || env.NEXT_PHASE === "phase-production-build") return [];
  return (env.GPS_PROVIDER ?? "").trim() === "mock" ? ["gps_provider_is_mock"] : [];
}

export function assertProductionEnv(env: EnvSource): void {
  const problems = productionEnvProblems(env);
  if (problems.length) {
    // 只输出变量名与错误码，不输出值（14.4）
    throw new Error(`env_invalid_in_production: ${problems.map((p) => `${p.key}(${p.code})`).join(", ")}`);
  }
}
