import "server-only";
import { redirect } from "@/lib/i18n/navigation";
import { ENTRY_LOCKDOWN } from "./entry";

/**
 * 阶段 A 关闭的入口：直接访问一律回首页（手册 A2）。
 * 放在页面最前面，早于 requireArea，避免访客先被引到登录页再看到“未开放”。
 */
export function requireStageAOpen(locale: string): void {
  if (ENTRY_LOCKDOWN) redirect({ href: "/", locale });
}
