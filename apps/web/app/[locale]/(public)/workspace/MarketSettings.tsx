import { getTranslations } from "next-intl/server";
import { listMarketSettings } from "@/lib/sites-backend/markets";
import type { CatalogDatabase } from "@/lib/sites-backend/catalog";
import type { Locale } from "@/lib/i18n/config";
import { saveCheckoutSettings } from "./actions";

const inputClass = "min-h-touch border px-2";

export async function MarketSettings({ db, actor, locale, feedback }: {
  db: CatalogDatabase; actor: string; locale: Locale; feedback?: string;
}) {
  const [settings, t] = await Promise.all([listMarketSettings(db, actor), getTranslations()]);
  const action = saveCheckoutSettings.bind(null, locale);
  const markets = [...settings.markets, { country_code: "", currency: "IDR", units_per_usd: 0, rate_date: "", enabled: 0 }];
  const accounts = [...settings.accounts, { id: "", country_code: "", label: "", account_name: "", account_no: "", enabled: 0 }];
  return (
    <section className="space-y-4 border-t pt-6">
      <h2 className="text-lg font-medium">{t("page.adminCountries")}</h2>
      {feedback === "error" && <p role="alert">{t("errors.unknown_error")}</p>}
      {feedback === "ok" && <p role="status">{t("common.reviewSaved")}</p>}
      {markets.map((market) => (
        <form action={action} key={market.country_code} className="grid gap-3 border p-4 tablet:grid-cols-2">
          <input type="hidden" name="kind" value="market" />
          <label className="grid gap-1">{t("workspace.marketCountry")}
            <input name="country" required maxLength={2} readOnly={Boolean(market.country_code)} defaultValue={market.country_code} className={inputClass} />
          </label>
          <label className="grid gap-1">{t("finance.currencyLocal")}
            <select name="currency" defaultValue={market.currency} className={inputClass}>
              <option>IDR</option><option>VND</option>
            </select>
          </label>
          <label className="grid gap-1">{t("workspace.marketRate")}
            <input name="rate" required type="number" min={1} max={1000000} defaultValue={market.units_per_usd || undefined} className={inputClass} />
          </label>
          <label className="grid gap-1">{t("workspace.rateDate")}
            <input name="date" required type="date" defaultValue={market.rate_date} className={inputClass} />
          </label>
          <label className="flex gap-2"><input type="checkbox" name="enabled" defaultChecked={market.enabled === 1} />{t("workspace.marketEnabled")}</label>
          <button className="min-h-touch bg-ink px-4 text-paper">{t("common.save")}</button>
        </form>
      ))}
      <h3 className="font-medium">{t("payment.bankAccount")}</h3>
      {accounts.map((account) => (
        <form action={action} key={account.id} className="grid gap-3 border p-4 tablet:grid-cols-2">
          <input type="hidden" name="kind" value="account" />
          <input type="hidden" name="id" value={account.id} />
          <label className="grid gap-1">{t("workspace.marketCountry")}
            <input name="country" required maxLength={2} readOnly={Boolean(account.id)} defaultValue={account.country_code} className={inputClass} />
          </label>
          <label className="grid gap-1">{t("workspace.bankLabel")}<input name="label" required maxLength={128} defaultValue={account.label} className={inputClass} /></label>
          <label className="grid gap-1">{t("payment.accountName")}<input name="name" required maxLength={128} defaultValue={account.account_name} className={inputClass} /></label>
          <label className="grid gap-1">{t("payment.accountNo")}<input name="number" required maxLength={128} defaultValue={account.account_no} className={inputClass} /></label>
          <label className="flex gap-2"><input type="checkbox" name="enabled" defaultChecked={account.enabled === 1} />{t("workspace.marketEnabled")}</label>
          <button className="min-h-touch bg-ink px-4 text-paper">{t("common.save")}</button>
        </form>
      ))}
    </section>
  );
}
