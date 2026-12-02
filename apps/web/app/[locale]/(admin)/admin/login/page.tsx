import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { AuthForm } from "@/components/layout/AuthForm";
import { FabricArt } from "@/components/site/FabricArt";
import { staffSignInAction } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";
import { redirect } from "@/lib/i18n/navigation";
import type { Locale } from "@/lib/i18n/config";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("staffTitle"), robots: { index: false } };
}

// 后台登录：工厂、仓库、财务、客服、客服主管、管理员从这里登录（客户请走前台 /login）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const session = await getSession();
  if (session && session.role !== "customer") redirect({ href: "/admin", locale });
  const tb = await getTranslations("backoffice");
  const doSignIn = staffSignInAction.bind(null, locale as Locale);
  return (
    <div className="grid min-h-dvh desktop:grid-cols-2">
      <div className="relative hidden overflow-hidden bg-ink text-paper desktop:block">
        <FabricArt id="staff-login" tone="charcoal" className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-black/20" />
        <div className="relative flex h-full flex-col justify-between p-12">
          <span className="font-display text-xl font-semibold tracking-[0.18em]">VELUNO</span>
          <div className="flex flex-col gap-3">
            <span className="eyebrow !text-accent-soft">{tb("title")}</span>
            <p className="max-w-md font-display text-2xl">{tb("loginTagline")}</p>
          </div>
        </div>
      </div>
      <div className="flex flex-col px-4 py-6">
        <Link href="/" className="inline-flex min-h-touch items-center gap-1 self-start text-sm text-gray-700 hover:text-ink">← {tb("backToSite")}</Link>
        <div className="flex flex-1 items-center">
          <AuthForm action={doSignIn} mode="signIn" variant="staff" />
        </div>
      </div>
    </div>
  );
}
