import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { ENTRY_LOCKDOWN } from "@/lib/stage/entry";
import { getSession } from "@/lib/auth/session";
import { ROLE_HOME } from "@/lib/auth/roles";
import { signOutAction } from "@/lib/auth/actions";
import { ContactTrigger } from "@/components/contact/ContactLauncher";

/** 关于我们下拉菜单的页面（全部可在后台编辑内容） */
export const ABOUT_LINKS = [
  { href: "/about", key: "about" },
  { href: "/manufacturers", key: "manufacturers" },
  { href: "/exhibitions", key: "exhibitions" },
  { href: "/showrooms", key: "showrooms" },
  { href: "/offices", key: "offices" },
] as const;

/**
 * 全站顶部导航：品牌、主导航（含“关于”下拉）、语言、购物车、登录/账户。
 * 登录按钮始终可见（负责人 2026-12-02 要求）；注册、购物车、订单仍受阶段开关控制。
 * 手机端用 <details> 折叠菜单，不需要任何客户端脚本。
 */
export async function SiteHeader() {
  const t = await getTranslations("nav");
  const ts = await getTranslations("site");
  const session = await getSession();
  const accountHref = session ? (session.role === "customer" ? "/account" : ROLE_HOME[session.role]) : "/login";

  return (
    <header className="sticky top-0 z-40 border-b border-gray-100 bg-paper/95 backdrop-blur no-print">
      <div className="hidden border-b border-gray-100 bg-sand tablet:block">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 text-xs text-gray-700">
          <span>{ts("topbar")}</span>
          <div className="flex items-center gap-4">
            <ContactTrigger label={ts("contactUs")} className="inline-flex min-h-[32px] items-center font-medium text-accent-deep hover:text-ink" />
            <Link href="/service" className="inline-flex min-h-[32px] items-center hover:text-ink">{ts("nav.service")}</Link>
            <Link href="/admin/login" className="inline-flex min-h-[32px] items-center hover:text-ink">{ts("staffLogin")}</Link>
          </div>
        </div>
      </div>

      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" className="inline-flex min-h-[64px] flex-col justify-center leading-none">
          <span className="font-display text-xl font-semibold tracking-[0.18em]">VELUNO</span>
          <span className="mt-1 hidden whitespace-nowrap text-[10px] tracking-[0.32em] text-accent-deep tablet:block">FABRICS · HOSPITALITY</span>
        </Link>

        <nav aria-label={t("menu")} className="hidden items-center gap-6 text-sm desktop:flex">
          <Link href="/" className="inline-flex min-h-touch items-center hover:text-accent-deep">{t("home")}</Link>
          <Link href="/factories" className="inline-flex min-h-touch items-center hover:text-accent-deep">{ts("nav.catalog")}</Link>
          <div className="group relative">
            <button type="button" aria-haspopup="true" className="inline-flex min-h-touch items-center gap-1 hover:text-accent-deep">
              {ts("nav.aboutGroup")} <span aria-hidden className="text-xs">▾</span>
            </button>
            <div className="invisible absolute left-1/2 top-full z-50 w-56 -translate-x-1/2 border border-gray-100 bg-paper py-2 opacity-0 shadow-sm transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
              {ABOUT_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="flex min-h-touch items-center px-4 hover:bg-sand">
                  {ts(`nav.${l.key}`)}
                </Link>
              ))}
            </div>
          </div>
          <Link href="/service" className="inline-flex min-h-touch items-center hover:text-accent-deep">{ts("nav.service")}</Link>
        </nav>

        <div className="flex items-center gap-1 text-sm">
          <LanguageSwitcher />
          {!ENTRY_LOCKDOWN && (
            <Link href="/cart" className="hidden min-h-touch items-center px-2 hover:text-accent-deep tablet:inline-flex">{t("cart")}</Link>
          )}
          {session ? (
            <>
              <Link href={accountHref} className="inline-flex min-h-touch items-center px-2 hover:text-accent-deep">
                {session.role === "customer" ? t("account") : ts("backoffice")}
              </Link>
              <form action={signOutAction} className="hidden tablet:block">
                <button type="submit" className="inline-flex min-h-touch items-center px-2 text-gray-700 hover:text-ink">{t("logout")}</button>
              </form>
            </>
          ) : (
            <Link href="/login" className="inline-flex min-h-[40px] items-center whitespace-nowrap bg-ink px-4 text-paper hover:bg-gray-700">
              {t("login")}
            </Link>
          )}

          <details className="relative desktop:hidden">
            <summary className="flex min-h-touch min-w-touch cursor-pointer list-none items-center justify-center" aria-label={t("menu")}>
              <span aria-hidden className="flex flex-col gap-1.5">
                <span className="block h-px w-5 bg-ink" />
                <span className="block h-px w-5 bg-ink" />
                <span className="block h-px w-5 bg-ink" />
              </span>
            </summary>
            <div className="absolute right-0 top-full z-50 w-64 border border-gray-100 bg-paper py-2 shadow-sm">
              <Link href="/" className="flex min-h-touch items-center px-4 hover:bg-sand">{t("home")}</Link>
              <Link href="/factories" className="flex min-h-touch items-center px-4 hover:bg-sand">{ts("nav.catalog")}</Link>
              {ABOUT_LINKS.map((l) => (
                <Link key={l.href} href={l.href} className="flex min-h-touch items-center px-4 hover:bg-sand">{ts(`nav.${l.key}`)}</Link>
              ))}
              <Link href="/service" className="flex min-h-touch items-center px-4 hover:bg-sand">{ts("nav.service")}</Link>
              <ContactTrigger label={ts("contactUs")} className="flex min-h-touch w-full items-center px-4 text-left text-accent-deep hover:bg-sand" />
              {!ENTRY_LOCKDOWN && (
                <>
                  <Link href="/cart" className="flex min-h-touch items-center px-4 hover:bg-sand">{t("cart")}</Link>
                  <Link href="/orders" className="flex min-h-touch items-center px-4 hover:bg-sand">{t("orders")}</Link>
                </>
              )}
              <div className="my-2 border-t border-gray-100" />
              <Link href="/admin/login" className="flex min-h-touch items-center px-4 text-gray-700 hover:bg-sand">{ts("staffLogin")}</Link>
              {session && (
                <form action={signOutAction}>
                  <button type="submit" className="flex min-h-touch w-full items-center px-4 text-left text-gray-700 hover:bg-sand">{t("logout")}</button>
                </form>
              )}
            </div>
          </details>
        </div>
      </div>
    </header>
  );
}
