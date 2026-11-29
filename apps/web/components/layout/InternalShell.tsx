import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { LanguageSwitcher } from "@/components/ui/LanguageSwitcher";

/**
 * 内部各端（工厂/仓库/财务/客服/后台）的统一外壳：桌面为“侧栏 + 内容区”，手机为顶部横向菜单（10.6）。
 * 工厂端、仓库端要求轻量：这里不引入任何客户端脚本。
 */
export async function InternalShell({ area, nav, children }: {
  area: "factory" | "warehouse" | "finance" | "cs" | "admin";
  nav: { href: string; titleKey: string }[];
  children: ReactNode;
}) {
  const ta = await getTranslations("area");
  const tp = await getTranslations("page");
  return (
    <div className="min-h-dvh desktop:grid desktop:grid-cols-[220px_1fr]">
      <aside className="border-b border-gray-100 bg-gray-50 desktop:border-b-0 desktop:border-r">
        <div className="flex items-center justify-between px-4">
          <span className="min-h-touch inline-flex items-center text-sm font-medium">■ {ta(area)}</span>
          <LanguageSwitcher />
        </div>
        <nav className="flex gap-1 overflow-x-auto px-2 pb-2 desktop:flex-col desktop:pb-4">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className="min-h-touch inline-flex items-center whitespace-nowrap px-2 text-sm text-gray-700 hover:text-ink">
              {tp(n.titleKey)}
            </Link>
          ))}
        </nav>
      </aside>
      <main className="mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
