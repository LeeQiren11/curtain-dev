import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/layout/AuthForm";
import { Breadcrumbs } from "@/components/site/PageHero";
import { signInAction } from "@/lib/auth/actions";
import type { Locale } from "@/lib/i18n/config";

// 客户登录（T04）。内部员工请用 /admin/login。
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("site");
  const ta = await getTranslations("auth");
  const doSignIn = signInAction.bind(null, locale as Locale);
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[{ href: "/", label: t("nav.home") }, { label: ta("signInTitle") }]} />
      <AuthForm action={doSignIn} mode="signIn" />
    </div>
  );
}
