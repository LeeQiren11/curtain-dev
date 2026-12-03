"use client";
import { useEffect, useState } from "react";
import { Link, usePathname } from "@/lib/i18n/navigation";

/**
 * 后台每个页面的返回入口（负责人 2026-12-03 要求“每页都能返回”）。
 * 按当前地址推算上一级：列表页返回工作台，详情页返回所属列表。
 * 页面自己已经放了面包屑（PageHeader / Breadcrumbs 带 data-crumbs）时不重复显示。
 */
export function BackofficeBack({ items, dashboardLabel, backLabel }: {
  items: { href: string; label: string }[];
  dashboardLabel: string;
  backLabel: string; // 含 {page} 占位
}) {
  const pathname = usePathname();
  const [hasOwn, setHasOwn] = useState(true);

  useEffect(() => {
    const id = window.requestAnimationFrame(() => setHasOwn(!!document.querySelector("main [data-crumbs]")));
    return () => window.cancelAnimationFrame(id);
  }, [pathname]);

  if (pathname === "/admin" || hasOwn) return null;

  const match = items
    .filter((i) => i.href !== "/admin" && (pathname === i.href || pathname.startsWith(`${i.href}/`)))
    .sort((a, b) => b.href.length - a.href.length)[0];
  const parent = match && pathname !== match.href ? match : { href: "/admin", label: dashboardLabel };

  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs no-print">
      <Link href={parent.href} className="inline-flex min-h-touch items-center gap-1 text-ink">
        <span aria-hidden>←</span> {backLabel.replace("{page}", parent.label)}
      </Link>
      <span className="text-gray-500">
        <Link href="/admin" className="hover:text-ink">{dashboardLabel}</Link>
        {match && (
          <>
            <span aria-hidden className="px-1 text-gray-300">/</span>
            {pathname === match.href ? <span className="text-gray-700">{match.label}</span> : <Link href={match.href} className="hover:text-ink">{match.label}</Link>}
          </>
        )}
      </span>
    </div>
  );
}
