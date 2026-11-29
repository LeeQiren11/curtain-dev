import { setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/layout/AuthForm";
import { signUpAction } from "@/lib/auth/actions";
import type { Locale } from "@/lib/i18n/config";

// register — 任务 T04：注册（角色固定 customer，见迁移 0001 的 fn_handle_new_user 触发器）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const doSignUp = signUpAction.bind(null, locale as Locale);
  return <AuthForm action={doSignUp} mode="signUp" showFullName />;
}
