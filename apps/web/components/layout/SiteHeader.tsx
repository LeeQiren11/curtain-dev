import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { ENTRY_LOCKDOWN } from "@/lib/stage/entry";

/**
 * 公开站与客户端的顶部导航：线（下边框）+ 留白。
 * 阶段 A（手册 A2）：购物车、订单、注册入口不露出；登录保留但不进导航，员工直接访问 /login。
 */
export function SiteHeader() {
  const t = useTranslations("nav");
  return (
    <header className="sticky top-0 z-30 border-b border-gray-100 bg-paper/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4">
        <Link href="/" className="min-h-touch inline-flex items-center text-base font-medium tracking-tight">
          ● CURTAIN
        </Link>
        <nav className="flex items-center gap-1 text-sm tablet:gap-4">
          <Link href="/factories" className="hidden min-h-touch items-center tablet:inline-flex">{t("factories")}</Link>
          {!ENTRY_LOCKDOWN && (
            <>
              <Link href="/cart" className="inline-flex min-h-touch items-center px-2">{t("cart")}</Link>
              <Link href="/orders" className="hidden min-h-touch items-center tablet:inline-flex">{t("orders")}</Link>
              <Link href="/login" className="inline-flex min-h-touch items-center px-2">{t("login")}</Link>
            </>
          )}
          <LanguageSwitcher />
        </nav>
      </div>
    </header>
  );
}
