import { afterEach, describe, expect, it, vi } from "vitest";
import { parseStageBOpen } from "@/lib/stage/entry";

describe("parseStageBOpen（阶段 B 入口开关，fail-closed）", () => {
  it("只有明确的 true 才开放", () => {
    expect(parseStageBOpen("true")).toBe(true);
  });

  it("忽略大小写与首尾空白", () => {
    expect(parseStageBOpen("TRUE")).toBe(true);
    expect(parseStageBOpen(" True \n")).toBe(true);
  });

  it("未填或为空一律关闭", () => {
    expect(parseStageBOpen(undefined)).toBe(false);
    expect(parseStageBOpen(null)).toBe(false);
    expect(parseStageBOpen("")).toBe(false);
    expect(parseStageBOpen("   ")).toBe(false);
  });

  it("其他写法一律关闭，避免拼错时意外开放", () => {
    for (const v of ["1", "yes", "on", "open", "false", "tru", "true1", "'true'", "\"true\""]) {
      expect(parseStageBOpen(v)).toBe(false);
    }
  });
});

describe("ENTRY_LOCKDOWN 取自 NEXT_PUBLIC_STAGE_B_OPEN", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("变量未设置时入口锁定", async () => {
    vi.stubEnv("NEXT_PUBLIC_STAGE_B_OPEN", "");
    vi.resetModules();
    const { ENTRY_LOCKDOWN } = await import("@/lib/stage/entry");
    expect(ENTRY_LOCKDOWN).toBe(true);
  });

  it("变量为 true 时入口开放", async () => {
    vi.stubEnv("NEXT_PUBLIC_STAGE_B_OPEN", "true");
    vi.resetModules();
    const { ENTRY_LOCKDOWN } = await import("@/lib/stage/entry");
    expect(ENTRY_LOCKDOWN).toBe(false);
  });

  it("变量拼错时入口仍锁定", async () => {
    vi.stubEnv("NEXT_PUBLIC_STAGE_B_OPEN", "ture");
    vi.resetModules();
    const { ENTRY_LOCKDOWN } = await import("@/lib/stage/entry");
    expect(ENTRY_LOCKDOWN).toBe(true);
  });
});
