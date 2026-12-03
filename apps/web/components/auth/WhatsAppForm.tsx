"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button, Input } from "@/components/ui";
import { whatsAppAction, type WhatsAppState } from "@/lib/auth/social/whatsapp";

/** WhatsApp 验证码登录：先填手机号收码，再填 6 位验证码。 */
export function WhatsAppForm({ locale, mode, next }: { locale: string; mode: "signin" | "link"; next: string | null }) {
  const t = useTranslations("social");
  const [state, action, pending] = useActionState<WhatsAppState, FormData>(whatsAppAction.bind(null, { locale, mode, next }), { step: "phone" });
  const phone = state.step === "code" ? state.phone : null;

  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-6 py-8">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-2xl font-medium">{t("whatsapp.title")}</h1>
        <p className="text-sm text-gray-700">{phone ? t("whatsapp.sentTo", { phone: `+${phone}` }) : t("whatsapp.subtitle")}</p>
      </div>

      <form action={action} className="flex flex-col gap-4" noValidate>
        {phone ? (
          <>
            <input type="hidden" name="intent" value="verify" />
            <input type="hidden" name="phone" value={phone} />
            <Input name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} label={t("whatsapp.code")} placeholder="123456" required />
          </>
        ) : (
          <>
            <input type="hidden" name="intent" value="send" />
            <Input name="phone" type="tel" label={t("whatsapp.phone")} placeholder={t("whatsapp.phonePlaceholder")} autoComplete="tel" required />
          </>
        )}
        {state.error ? <p role="alert" className="text-sm text-ink">■ {t(`errors.${state.error}`)}</p> : null}
        <Button type="submit" disabled={pending}>{pending ? t("pending") : phone ? t("whatsapp.verify") : t("whatsapp.sendCode")}</Button>
      </form>

      {phone ? (
        <form action={action}>
          <input type="hidden" name="intent" value="send" />
          <input type="hidden" name="phone" value={`+${phone}`} />
          <button type="submit" disabled={pending} className="inline-flex min-h-touch items-center text-sm underline-offset-4 hover:underline">
            {t("whatsapp.resend")}
          </button>
        </form>
      ) : null}
    </section>
  );
}
