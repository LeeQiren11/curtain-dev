import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";
import { navFor } from "@/lib/backoffice/nav";
import { BackofficeBack } from "./BackofficeBack";
import { signOutAction } from "@/lib/auth/actions";
import type { Role } from "@/lib/auth/roles";

/**
 * 统一后台外壳（工厂/仓库/财务/客服/运营共用）：桌面为“侧栏 + 内容区”，手机为顶部可折叠菜单（10.6）。
 * 侧栏按登录角色显示能进入的区块，各角色的页面互相衔接（工作台 → 各自待办 → 下一环节）。
 * 不引入客户端脚本，工厂与仓库在手机/平板上也轻量可用。
 */
export async function InternalShell({ role, email, children }: {
  role: Role;
  email?: string | null;
  /** @deprecated 保留参数以兼容旧调用，导航已统一由角色决定 */
  area?: string;
  nav?: unknown;
  children: ReactNode;
}) {
  const tb = await getTranslations("backoffice");
  const ta = await getTranslations("area");
  const tp = await getTranslations("page");
  const ts = await getTranslations("site");
  const sections = navFor(role);
  const label = (key: string) => (tb.has(`nav.${key}`) ? tb(`nav.${key}`) : tp(key));
  const backItems = sections.flatMap((s) => s.items.map((n) => ({ href: n.href, label: label(n.key) })));

  const navList = (
    <nav className="flex flex-col gap-5 px-3 pb-6">
      {sections.map((s) => (
        <div key={s.area} className="flex flex-col">
          {s.area !== "home" && (
            <span className="px-2 pb-1 text-[11px] uppercase tracking-[0.2em] text-gray-500">{ta(s.area)}</span>
          )}
          {s.items.map((n) => (
            <Link key={n.href} href={n.href} className="inline-flex min-h-[40px] items-center px-2 text-sm text-gray-700 hover:bg-sand hover:text-ink">
              {label(n.key)}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );

  return (
    <div className="min-h-dvh bg-gray-50 desktop:grid desktop:grid-cols-[248px_1fr]">
      <aside className="border-b border-gray-100 bg-paper desktop:sticky desktop:top-0 desktop:h-dvh desktop:overflow-y-auto desktop:border-b-0 desktop:border-r no-print">
        <div className="flex items-center justify-between gap-2 px-4 py-3">
          <Link href="/admin" className="flex flex-col leading-none">
            <span className="font-display text-lg font-semibold tracking-[0.18em]">VELUNO</span>
            <span className="mt-1 text-[10px] tracking-[0.28em] text-accent-deep">{tb("title")}</span>
          </Link>
          <LanguageSwitcher />
        </div>
        <div className="mx-4 mb-4 flex flex-col gap-1 border border-gray-100 bg-sand px-3 py-2 text-xs">
          <span className="text-gray-500">{tb("signedInAs")}</span>
          <span className="truncate">{email ?? "—"}</span>
          <span className="text-accent-deep">● {tb(`roles.${role}`)}</span>
        </div>
        <details className="desktop:hidden" open={false}>
          <summary className="mx-4 mb-3 flex min-h-touch cursor-pointer list-none items-center justify-between border border-gray-100 px-3 text-sm">
            {tb("menu")} <span aria-hidden>▾</span>
          </summary>
          {navList}
        </details>
        <div className="hidden desktop:block">{navList}</div>
        <div className="flex flex-col gap-1 border-t border-gray-100 px-5 py-4 text-sm">
          <Link href="/" className="inline-flex min-h-[40px] items-center text-gray-700 hover:text-ink">← {tb("backToSite")}</Link>
          <form action={signOutAction}>
            <button type="submit" className="inline-flex min-h-[40px] items-center text-gray-700 hover:text-ink">{tb("signOut")}</button>
          </form>
        </div>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-6 tablet:px-8 tablet:py-8">
        <BackofficeBack items={backItems} dashboardLabel={tb("nav.dashboard")} backLabel={ts("backTo", { page: "{page}" })} />
        {children}
      </main>
    </div>
  );
}
