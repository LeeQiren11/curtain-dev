import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/site/PageHero";
import { AuthForm } from "@/components/layout/AuthForm";
import { signUpAction } from "@/lib/auth/actions";
import { requireStageAOpen } from "@/lib/stage/guard";
import type { Locale } from "@/lib/i18n/config";

// register — 任务 T04：注册（角色固定 customer，见迁移 0001 的 fn_handle_new_user 触发器）
// 阶段 A：注册入口关闭，直接访问回首页（手册 A2）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  requireStageAOpen(locale);
  const doSignUp = signUpAction.bind(null, locale as Locale);
  const t = await getTranslations("site");
  const ta = await getTranslations("auth");
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[{ href: "/", label: t("nav.home") }, { href: "/login", label: ta("signInTitle") }, { label: ta("signUpTitle") }]} />
      <AuthForm action={doSignUp} mode="signUp" showFullName />
    </div>
  );
}
