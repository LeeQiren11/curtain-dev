import { setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/layout/AuthForm";
import { signInAction } from "@/lib/auth/actions";
import type { Locale } from "@/lib/i18n/config";

// login — 任务 T04：登录 + 按角色跳转（见 docs/FRAMEWORK.md 任务→文件对照表）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const doSignIn = signInAction.bind(null, locale as Locale);
  return <AuthForm action={doSignIn} mode="signIn" />;
}
