"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@/components/ui";
import { Link } from "@/lib/i18n/navigation";
import { ENTRY_LOCKDOWN } from "@/lib/stage/entry";
import type { AuthActionResult } from "@/lib/auth/actions";

/**
 * 登录/注册/找回密码共用表单（T04）。
 * 文案全部来自 i18n 的 auth.* 与 errors.*，组件内不写死任何文字。
 * action 由页面作为 Server Action 传入，用 useActionState 承载校验结果。
 */
export function AuthForm({
  action,
  mode,
  showFullName,
  variant = "customer",
}: {
  action: (prev: AuthActionResult, formData: FormData) => Promise<AuthActionResult>;
  mode: "signIn" | "signUp" | "forgot";
  showFullName?: boolean;
  /** staff：后台登录页，不显示注册入口，改为提示客户去前台登录 */
  variant?: "customer" | "staff";
}) {
  const t = useTranslations("auth");
  const te = useTranslations("errors");
  const [state, formAction, pending] = useActionState<AuthActionResult, FormData>(action, { error: "" });

  const title = variant === "staff" ? t("staffTitle") : mode === "signIn" ? t("signInTitle") : mode === "signUp" ? t("signUpTitle") : t("forgotTitle");
  const submit = mode === "signIn" ? t("signIn") : mode === "signUp" ? t("signUp") : t("sendReset");

  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-medium">{title}</h1>
        <p className="text-sm text-gray-700">{variant === "staff" ? t("staffSubtitle") : mode === "signIn" ? t("signInSubtitle") : null}</p>
      </div>

      <form action={formAction} className="flex flex-col gap-4" noValidate>
        {showFullName && (
          <Input name="fullName" label={t("fullName")} placeholder={t("fullNamePlaceholder")} autoComplete="name" />
        )}
        <Input
          name="email"
          type="email"
          label={t("email")}
          placeholder={t("emailPlaceholder")}
          autoComplete="email"
          required
        />
        {mode !== "forgot" && (
          <Input
            name="password"
            type="password"
            label={t("password")}
            placeholder={t("passwordPlaceholder")}
            autoComplete={mode === "signIn" ? "current-password" : "new-password"}
            required
          />
        )}

        {"error" in state && state.error ? (
          <p role="alert" className="text-sm text-ink">■ {te(state.error)}</p>
        ) : null}
        {"success" in state && state.success && mode === "forgot" ? (
          <p role="status" className="text-sm text-gray-700">■ {t("resetSent")}</p>
        ) : null}
        {"success" in state && state.success && mode === "signUp" ? (
          <p role="status" className="text-sm text-gray-700">■ {t("confirmSent")}</p>
        ) : null}

        <Button type="submit" disabled={pending}>
          {pending ? t("pending") : submit}
        </Button>
      </form>

      {mode === "signIn" && (
        <div className="flex flex-col gap-2 text-sm">
          <Link href="/forgot-password" className="inline-flex min-h-touch items-center underline-offset-4 hover:underline">
            {t("forgotLink")}
          </Link>
          {variant === "staff" ? (
            <p className="text-gray-700">
              {t("customerHint")} <Link href="/login" className="underline-offset-4 underline">{t("customerLoginLink")}</Link>
            </p>
          ) : (
            <p className="text-gray-700">
              {t("staffHint")} <Link href="/admin/login" className="underline-offset-4 underline">{t("staffLoginLink")}</Link>
            </p>
          )}
          {variant !== "staff" && !ENTRY_LOCKDOWN && (
            <p className="text-gray-700">
              {t("noAccount")} <Link href="/register" className="underline-offset-4 underline">{t("signUpLink")}</Link>
            </p>
          )}
        </div>
      )}
      {mode === "signUp" && (
        <p className="text-sm text-gray-700">
          {t("haveAccount")} <Link href="/login" className="underline-offset-4 underline">{t("signInLink")}</Link>
        </p>
      )}
      {mode === "forgot" && (
        <Link href="/login" className="inline-flex min-h-touch items-center text-sm underline-offset-4 hover:underline">
          {t("backToSignIn")}
        </Link>
      )}
    </section>
  );
}
