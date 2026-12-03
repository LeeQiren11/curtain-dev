import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { requireArea } from "@/lib/auth/guard";
import { signOutAction } from "@/lib/auth/actions";
import { PageHeader } from "@/components/site/PageHero";
import { LinkedAccounts } from "@/components/auth/LinkedAccounts";
import { isPlaceholderEmail } from "@/lib/auth/social/pure";
import type { Locale } from "@/lib/i18n/config";

// 客户账户：入口汇总（我的订单、购物车、继续选材）与退出登录。语言/国家偏好仍由页头切换器设置（T06）。
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ social_error?: string; social_linked?: string }>;
}) {
  const { locale } = await params;
  const sp = await searchParams;
  setRequestLocale(locale);
  const session = await requireArea(locale as Locale, "customer", "/account");
  const ts = await getTranslations("site");
  const tn = await getTranslations("nav");
  const links = [
    { href: "/orders", label: tn("orders") },
    { href: "/cart", label: tn("cart") },
    { href: "/factories", label: ts("nav.catalog") },
    { href: "/service", label: ts("nav.service") },
  ];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/", label: ts("nav.home") }, { label: ts("account") }]} title={ts("account")} meta={isPlaceholderEmail(session.email) ? undefined : session.email} />
      <ul className="grid gap-3 tablet:grid-cols-2">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-[72px] items-center justify-between border border-gray-100 bg-paper px-5 hover:border-accent">
              <span>{l.label}</span><span aria-hidden className="text-accent-deep">→</span>
            </Link>
          </li>
        ))}
      </ul>
      <LinkedAccounts locale={locale} error={sp.social_error} linked={sp.social_linked} />
      <form action={signOutAction}>
        <button type="submit" className="min-h-touch border border-ink px-5 text-sm">{tn("logout")}</button>
      </form>
    </div>
  );
}
