import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { enabledProviders, linkedProviders } from "@/lib/auth/social/server";
import { isSocialError, isSocialProvider } from "@/lib/auth/social/pure";
import { ProviderIcon } from "./ProviderIcon";

/** “我的账户”里的登录方式：已关联的显示“已关联”，未关联的可点“关联”（迁移 0020）。 */
export async function LinkedAccounts({ locale, error, linked }: { locale: string; error?: string | null; linked?: string | null }) {
  const t = await getTranslations("social");
  const providers = await enabledProviders((await headers()).get("user-agent"));
  if (providers.length === 0) return null;
  const have = await linkedProviders();
  const err = isSocialError(error) ? error : null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-xl font-medium">{t("account.title")}</h2>
        <p className="text-sm text-gray-700">{t("account.subtitle")}</p>
      </div>
      {err ? <p role="alert" className="text-sm text-ink">■ {t(`errors.${err}`)}</p> : null}
      {!err && linked ? (
        <p role="status" className="text-sm text-gray-700">■ {isSocialProvider(linked) ? t("account.linkedOkProvider", { provider: t(`providers.${linked}`) }) : t("account.linkedOk")}</p>
      ) : null}
      <ul className="grid gap-2 tablet:grid-cols-2">
        {providers.map((p) => {
          const done = have.has(p);
          const href = p === "whatsapp" ? null : `/api/auth/social/${p}?${new URLSearchParams({ locale, mode: "link" })}`;
          return (
            <li key={p} className="flex min-h-[56px] items-center justify-between gap-3 border border-gray-100 bg-paper px-4">
              <span className="flex items-center gap-3 text-sm">
                <ProviderIcon provider={p} />
                {t(`providers.${p}`)}
              </span>
              {done ? (
                <span className="text-sm text-gray-700">{t("account.linked")}</span>
              ) : href ? (
                <a href={href} rel="nofollow" className="text-sm text-accent-deep underline-offset-4 hover:underline">{t("account.link")}</a>
              ) : (
                <Link href="/login/whatsapp?mode=link" className="text-sm text-accent-deep underline-offset-4 hover:underline">{t("account.link")}</Link>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
