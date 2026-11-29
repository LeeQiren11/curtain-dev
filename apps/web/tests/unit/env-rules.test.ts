import { describe, expect, it } from "vitest";
import { assertProductionEnv, productionEnvProblems, productionEnvWarnings } from "@/lib/env.rules";

const okProd = { NODE_ENV: "production", APP_BASE_URL: "https://shop.example.com", GPS_PROVIDER: "tive" };

describe("生产环境配置校验（14.1；核对报告 A2、A5、A7）", () => {
  it("开发环境与构建阶段不检查", () => {
    expect(productionEnvProblems({ NODE_ENV: "development" })).toEqual([]);
    expect(productionEnvProblems({ NODE_ENV: "production", NEXT_PHASE: "phase-production-build" })).toEqual([]);
  });

  it("生产环境 APP_BASE_URL 缺失或指向本机时拒绝启动", () => {
    expect(productionEnvProblems({ ...okProd, APP_BASE_URL: "" })).toContainEqual({ key: "APP_BASE_URL", code: "env_missing" });
    expect(productionEnvProblems({ ...okProd, APP_BASE_URL: "http://localhost:3000" })).toContainEqual({
      key: "APP_BASE_URL",
      code: "env_localhost_in_production",
    });
  });

  it("生产环境 GPS_PROVIDER 必须显式填写；显式填 mock 只给出警告", () => {
    expect(productionEnvProblems({ ...okProd, GPS_PROVIDER: undefined })).toContainEqual({ key: "GPS_PROVIDER", code: "env_missing" });
    expect(productionEnvProblems({ ...okProd, GPS_PROVIDER: "mock" })).toEqual([]);
    expect(productionEnvWarnings({ ...okProd, GPS_PROVIDER: "mock" })).toEqual(["gps_provider_is_mock"]);
  });

  it("启用翻译时必须设置 TRANSLATE_DAILY_LIMIT", () => {
    expect(productionEnvProblems({ ...okProd, DEEPSEEK_API_KEY: "k" })).toContainEqual({ key: "TRANSLATE_DAILY_LIMIT", code: "env_missing" });
    expect(productionEnvProblems({ ...okProd, DEEPSEEK_API_KEY: "k", TRANSLATE_DAILY_LIMIT: "500" })).toEqual([]);
  });

  it("报错信息只含变量名，不含变量值", () => {
    expect(() => assertProductionEnv({ ...okProd, APP_BASE_URL: "http://127.0.0.1:9999/secret" })).toThrow(/APP_BASE_URL/);
    expect(() => assertProductionEnv({ ...okProd, APP_BASE_URL: "http://127.0.0.1:9999/secret" })).not.toThrow(/secret/);
  });
});
