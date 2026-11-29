import { sitesRuntime } from "@/lib/sites-backend/runtime";
import { sitesSignInPath } from "@/lib/sites-backend/identity";
import { connection } from "next/server";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/layout/AuthForm";
import { signUpAction } from "@/lib/auth/actions";
import type { Locale } from "@/lib/i18n/config";

// register — 任务 T04：注册（角色固定 customer，见迁移 0001 的 fn_handle_new_user 触发器）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  await connection();
  if (sitesRuntime()?.DB) {
    const t = await getTranslations("workspace");
    return (
      <section className="mx-auto grid max-w-sm gap-6 py-8">
        <h1 className="text-xl font-medium">{t("signIn")}</h1>
        <a className="inline-flex min-h-touch items-center bg-ink px-4 text-paper" href={sitesSignInPath(locale)} target="_top">
          {t("continue")}
        </a>
      </section>
    );
  }
  const doSignUp = signUpAction.bind(null, locale as Locale);
  return <AuthForm action={doSignUp} mode="signUp" showFullName />;
}
