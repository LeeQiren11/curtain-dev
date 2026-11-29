import { setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/layout/AuthForm";
import { resetPasswordAction } from "@/lib/auth/actions";
import type { Locale } from "@/lib/i18n/config";

// forgotPassword — 任务 T04：找回密码（一律返回成功文案，不泄露邮箱是否存在）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const doReset = resetPasswordAction.bind(null, locale as Locale);
  return <AuthForm action={doReset} mode="forgot" />;
}
