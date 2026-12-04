import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/site/PageHero";
import { ResetPasswordForm } from "@/components/auth/ResetPasswordForm";
import { updatePasswordAction } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";
import { Link } from "@/lib/i18n/navigation";
import type { Locale } from "@/lib/i18n/config";

export const metadata: Metadata = { robots: { index: false } };

/**
 * 设置新密码。重置邮件的链接经 /api/auth/callback?mode=recovery 换成登录会话后跳到这里。
 * 没有会话（链接过期、已用过或在另一个浏览器打开）时，提示重新申请。
 */
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("site");
  const ta = await getTranslations("auth");
  const te = await getTranslations("errors");
  const session = await getSession();
  const doUpdate = updatePasswordAction.bind(null, locale as Locale);
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[{ href: "/", label: t("nav.home") }, { href: "/login", label: ta("signInTitle") }, { label: ta("resetTitle") }]} />
      {session ? (
        <ResetPasswordForm action={doUpdate} />
      ) : (
        <section className="mx-auto flex w-full max-w-sm flex-col gap-4 py-8">
          <h1 className="font-display text-2xl font-medium">{ta("resetTitle")}</h1>
          <p role="alert" className="text-sm text-ink">■ {te("reset_link_expired")}</p>
          <Link href="/forgot-password" className="inline-flex min-h-touch items-center text-sm underline underline-offset-4">
            {ta("requestNewLink")}
          </Link>
        </section>
      )}
    </div>
  );
}
