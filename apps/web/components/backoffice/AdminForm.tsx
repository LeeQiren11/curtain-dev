"use client";

import { useActionState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import type { AdminResult } from "@/lib/admin/cms-actions";

/** 后台通用表单：提交 Server Action，显示保存成功或错误（文案来自 i18n）。 */
export function AdminForm({ action, children, submitLabel, danger = false, className = "", confirmText }: {
  action: (prev: AdminResult, fd: FormData) => Promise<AdminResult>;
  children?: ReactNode;
  submitLabel: string;
  danger?: boolean;
  className?: string;
  /** 设置后提交前弹出浏览器确认（仅用于删除类操作） */
  confirmText?: string;
}) {
  const t = useTranslations("cmsAdmin");
  const te = useTranslations("errors");
  const [state, formAction, pending] = useActionState<AdminResult, FormData>(action, { ok: false });
  const submitted = state.ok || Boolean(state.code);
  return (
    <form
      action={formAction}
      className={`flex flex-col gap-4 ${className}`}
      onSubmit={(e) => {
        if (confirmText && !window.confirm(confirmText)) e.preventDefault();
      }}
    >
      {children}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending}
          className={`min-h-touch px-5 text-sm disabled:opacity-40 ${danger ? "border border-ink bg-paper text-ink" : "bg-ink text-paper hover:bg-gray-700"}`}>
          {pending ? t("saving") : submitLabel}
        </button>
        {submitted && !pending && (
          state.ok
            ? <span role="status" className="text-sm text-accent-deep">● {t("saved")}</span>
            : <span role="alert" className="text-sm">■ {te.has(state.code ?? "") ? te(state.code ?? "unknown_error") : te("unknown_error")}</span>
        )}
      </div>
    </form>
  );
}
