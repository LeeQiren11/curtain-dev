import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { enabledProviders } from "@/lib/auth/social/server";
import { isSocialError } from "@/lib/auth/social/pure";
import { ProviderIcon } from "./ProviderIcon";

/**
 * 登录/注册页的第三方登录按钮（迁移 0020，docs/SOCIAL-LOGIN.md）。
 * 只显示已配置好的方式；一个都没配置时整块不显示。
 */
export async function SocialLogin({ locale, next, error }: { locale: string; next?: string | null; error?: string | null }) {
  const t = await getTranslations("social");
  const providers = await enabledProviders((await headers()).get("user-agent"));
  const err = isSocialError(error) ? error : null;
  if (providers.length === 0 && !err) return null;

  const q = (extra: Record<string, string> = {}) => {
    const p = new URLSearchParams({ locale, ...extra });
    if (next) p.set("next", next);
    return p.toString();
  };

  return (
    <section className="mx-auto flex w-full max-w-sm flex-col gap-3 pb-8">
      {err ? <p role="alert" className="text-sm text-ink">■ {t(`errors.${err}`)}</p> : null}
      {providers.length > 0 && (
        <>
          <div className="flex items-center gap-3 text-xs text-gray-700">
            <span className="h-px flex-1 bg-gray-100" />
            {t("divider")}
            <span className="h-px flex-1 bg-gray-100" />
          </div>
          <div className="flex flex-col gap-2">
            {providers.map((p) => {
              const cls = "flex min-h-touch items-center gap-3 border border-gray-100 bg-paper px-4 text-sm hover:border-accent";
              const label = t("continueWith", { provider: t(`providers.${p}`) });
              return p === "whatsapp" ? (
                <Link key={p} href={next ? `/login/whatsapp?next=${encodeURIComponent(next)}` : "/login/whatsapp"} className={cls}>
                  <ProviderIcon provider={p} />
                  <span>{label}</span>
                </Link>
              ) : (
                <a key={p} href={`/api/auth/social/${p}?${q()}`} className={cls} rel="nofollow">
                  <ProviderIcon provider={p} />
                  <span>{label}</span>
                </a>
              );
            })}
          </div>
          <p className="text-xs text-gray-700">{t("autoLinkHint")}</p>
        </>
      )}
    </section>
  );
}
