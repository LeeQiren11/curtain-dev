import { getTranslations, setRequestLocale } from "next-intl/server";
import { Breadcrumbs } from "@/components/site/PageHero";
import { WhatsAppForm } from "@/components/auth/WhatsAppForm";
import { whatsappConfig } from "@/lib/auth/social/server";
import { safeNext } from "@/lib/auth/social/pure";
import { redirect } from "@/lib/i18n/navigation";

// WhatsApp 验证码登录（迁移 0020）。未配置 WhatsApp 时回到登录页。
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ mode?: string; next?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  if (!whatsappConfig()) redirect({ href: "/login", locale });
  const t = await getTranslations("site");
  const ta = await getTranslations("auth");
  const ts = await getTranslations("social");
  return (
    <div className="flex flex-col gap-4">
      <Breadcrumbs crumbs={[{ href: "/", label: t("nav.home") }, { href: "/login", label: ta("signInTitle") }, { label: ts("providers.whatsapp") }]} />
      <WhatsAppForm locale={locale} mode={sp.mode === "link" ? "link" : "signin"} next={safeNext(sp.next)} />
    </div>
  );
}
