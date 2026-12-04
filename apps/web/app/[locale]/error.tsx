"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";

/** 页面出错时的兜底：给客户“重试 / 回首页”，而不是空白页。错误编号便于客服对照日志。 */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("errorPage");
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-[60dvh] w-full max-w-xl flex-col items-start justify-center gap-4 px-4 py-16">
      <span aria-hidden className="text-xl">■</span>
      <h1 className="font-display text-2xl font-medium">{t("title")}</h1>
      <p className="text-gray-700">{t("body")}</p>
      {error.digest ? <p className="text-xs text-gray-700">{t("ref", { ref: error.digest })}</p> : null}
      <div className="flex flex-wrap gap-3">
        <button type="button" onClick={reset} className="inline-flex min-h-touch items-center border border-ink px-4 text-sm">
          {t("retry")}
        </button>
        <Link href="/" className="inline-flex min-h-touch items-center px-4 text-sm underline underline-offset-4">{t("home")}</Link>
      </div>
    </main>
  );
}
