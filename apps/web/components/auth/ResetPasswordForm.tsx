"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@/components/ui";
import { Link } from "@/lib/i18n/navigation";
import type { AuthActionResult } from "@/lib/auth/actions";

/** 设置新密码表单：点重置邮件里的链接后到这里（/reset-password）。 */
export function ResetPasswordForm({
  action,
}: {
  action: (prev: AuthActionResult, formData: FormData) => Promise<AuthActionResult>;
}) {
  const t = useTranslations("auth");
  const te = useTranslations("errors");
  const [state, formAction, pending] = useActionState<AuthActionResult, FormData>(action, { error: "" });
  const expired = "error" in state && state.error === "reset_link_expired";

  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-medium">{t("resetTitle")}</h1>
        <p className="text-sm text-gray-700">{t("resetSubtitle")}</p>
      </div>
      <form action={formAction} className="flex flex-col gap-4" noValidate>
        <Input
          name="password"
          type="password"
          label={t("newPassword")}
          placeholder={t("passwordPlaceholder")}
          autoComplete="new-password"
          minLength={8}
          required
        />
        <Input
          name="confirm"
          type="password"
          label={t("confirmPassword")}
          autoComplete="new-password"
          minLength={8}
          required
        />
        {"error" in state && state.error ? (
          <p role="alert" className="text-sm text-ink">■ {te(state.error)}</p>
        ) : null}
        <Button type="submit" disabled={pending}>
          {pending ? t("pending") : t("savePassword")}
        </Button>
      </form>
      {expired ? (
        <Link href="/forgot-password" className="inline-flex min-h-touch items-center text-sm underline underline-offset-4">
          {t("requestNewLink")}
        </Link>
      ) : null}
    </section>
  );
}
