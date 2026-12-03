import { getTranslations, setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/layout/AuthForm";
import { SocialLogin } from "@/components/auth/SocialLogin";
import { safeNext } from "@/lib/auth/social/pure";
import { Breadcrumbs } from "@/components/site/PageHero";
import { signInAction } from "@/lib/auth/actions";
import type { Locale } from "@/lib/i18n/config";

// 客户登录（T04）。内部员工请用 /admin/login。
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; social_error?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations("site");
  const ta = await getTranslations("auth");
  const doSignIn = signInAction.bind(null, locale as Locale);
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[{ href: "/", label: t("nav.home") }, { label: ta("signInTitle") }]} />
      <AuthForm action={doSignIn} mode="signIn" />
      <SocialLogin locale={locale} next={safeNext(sp.next)} error={sp.social_error} />
    </div>
  );
}
