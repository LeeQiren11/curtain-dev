import { getTranslations, setRequestLocale } from "next-intl/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { createClient } from "@/lib/supabase/server";
import { appBaseUrl } from "@/lib/env.server";
import { PROVIDER_SPECS, PROVIDERS, type ProviderId } from "@/lib/payments/catalog";
import { saveCountryTaxAction, saveGatewayAction, saveMethodFeesAction } from "@/lib/admin/payment-settings-actions";

type GatewayRow = {
  provider: ProviderId; enabled: boolean; mode: string; methods: string[]; countries: string[];
  charge_currency: string; public_config: Record<string, string> | null; sort: number;
};
type FeeRow = { method: string; fee_percent: number; fee_fixed_usd: number };
type CountryRow = { code: string; currency: string; tax_label: string | null; tax_rate: number | null; tax_note: string | null };

const input = "min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm";

// 在线支付与税费：渠道密钥、付款方式手续费、国家税率（admin 专用，外层布局已校验角色）
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("payAdmin");
  const tm = await getTranslations("payMethod");
  const tb = await getTranslations("backoffice");
  const tc = await getTranslations("cmsAdmin");
  const db = (await createClient()) as unknown as SupabaseClient;

  const [{ data: gw }, { data: keys }, { data: fees }, { data: countries }] = await Promise.all([
    db.from("payment_gateways").select("provider, enabled, mode, methods, countries, charge_currency, public_config, sort").order("sort"),
    db.rpc("fn_admin_gateway_secret_keys"),
    db.from("payment_method_fees").select("method, fee_percent, fee_fixed_usd").order("sort"),
    db.from("countries").select("code, currency, tax_label, tax_rate, tax_note").order("sort"),
  ]);
  const gateways = (gw ?? []) as GatewayRow[];
  const filled = new Map(((keys ?? []) as { provider: string; keys: string[] }[]).map((k) => [k.provider, new Set(k.keys)]));
  const allCountries = ((countries ?? []) as CountryRow[]);
  const base = appBaseUrl();

  return (
    <div className="flex flex-col gap-8">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: tb("nav.adminOnlinePayments") }]}
        title={tb("nav.adminOnlinePayments")} meta={t("intro")} />

      {/* ---------- 支付渠道 ---------- */}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("gateways")}</h2>
        <p className="text-sm text-gray-700">{t("gatewaysHint")}</p>
        <ul className="flex flex-col gap-3">
          {PROVIDERS.map((id) => {
            const spec = PROVIDER_SPECS[id];
            const g = gateways.find((x) => x.provider === id);
            if (!g) return null;
            const have = filled.get(id) ?? new Set<string>();
            const ready = spec.secretFields.every((f) => have.has(f))
              && spec.publicFields.filter((f) => f !== "domain").every((f) => g.public_config?.[f]);
            return (
              <li key={id} className="border border-gray-100 bg-paper">
                <details>
                  <summary className="flex min-h-touch cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                    <span className="font-medium">{spec.name}</span>
                    <span className="text-xs text-gray-500">
                      {g.enabled ? `● ${t("enabled")}` : `○ ${t("disabled")}`} · {g.mode === "live" ? t("live") : t("test")} · {ready ? t("keysReady") : `■ ${t("keysMissing")}`}
                      {g.methods.length > 0 && ` · ${g.methods.map((m) => tm(`m.${m}`)).join(" / ")}`}
                    </span>
                  </summary>
                  <div className="flex flex-col gap-3 border-t border-gray-100 p-4 text-sm">
                    <p className="text-xs text-gray-500">
                      {t("signup")}: <a className="underline" href={spec.signupUrl} target="_blank" rel="noopener noreferrer">{spec.signupUrl}</a>
                      {" · "}{t("keysAt")}: <a className="underline" href={spec.keysUrl} target="_blank" rel="noopener noreferrer">{spec.keysUrl}</a>
                    </p>
                    <p className="text-xs text-gray-500">{t("webhook")}: <span className="select-all font-mono text-ink">{base}/api/webhooks/gateway/{id}</span></p>
                    <AdminForm action={saveGatewayAction} submitLabel={tc("save")}>
                      <input type="hidden" name="provider" value={id} />
                      <div className="flex flex-wrap gap-4">
                        <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={g.enabled} /> {t("enable")}</label>
                        <label className="flex items-center gap-2">{t("mode")}
                          <select name="mode" defaultValue={g.mode} className={input}>
                            <option value="test">{t("test")}</option><option value="live">{t("live")}</option>
                          </select>
                        </label>
                        {id !== "momo" && id !== "zalopay" && (
                          <label className="flex items-center gap-2">{t("chargeCurrency")}
                            <select name="charge_currency" defaultValue={g.charge_currency} className={input}>
                              <option value="local">{t("chargeLocal")}</option><option value="USD">USD</option>
                            </select>
                          </label>
                        )}
                      </div>
                      <fieldset className="flex flex-col gap-1">
                        <legend className="mb-1 font-medium">{t("methods")}</legend>
                        <div className="flex flex-wrap gap-3">
                          {spec.methods.map((m) => (
                            <label key={m} className="flex items-center gap-1"><input type="checkbox" name="methods" value={m} defaultChecked={g.methods.includes(m)} /> {tm(`m.${m}`)}</label>
                          ))}
                        </div>
                      </fieldset>
                      <fieldset className="flex flex-col gap-1">
                        <legend className="mb-1 font-medium">{t("countries")}</legend>
                        <div className="flex flex-wrap gap-3">
                          {allCountries.map((c) => (
                            <label key={c.code} className="flex items-center gap-1"><input type="checkbox" name="countries" value={c.code} defaultChecked={g.countries.includes(c.code)} /> {c.code}</label>
                          ))}
                        </div>
                        <span className="text-xs text-gray-500">{t("countriesHint")}</span>
                      </fieldset>
                      <div className="grid gap-3 tablet:grid-cols-2">
                        {spec.publicFields.map((f) => (
                          <label key={f} className="flex flex-col gap-1">
                            <span className="text-gray-700">{f}</span>
                            {f.endsWith("_key")
                              ? <textarea name={`public.${f}`} defaultValue={g.public_config?.[f] ?? ""} rows={3} className="rounded-field border border-gray-300 bg-paper p-2 font-mono text-xs" />
                              : <input name={`public.${f}`} defaultValue={g.public_config?.[f] ?? ""} className={input} />}
                          </label>
                        ))}
                        {spec.secretFields.map((f) => (
                          <label key={f} className="flex flex-col gap-1">
                            <span className="text-gray-700">{f} {have.has(f) ? `· ${t("filled")}` : ""}</span>
                            {f === "private_key"
                              ? <textarea name={`secret.${f}`} rows={3} autoComplete="off" placeholder={have.has(f) ? t("keepBlank") : ""} className="rounded-field border border-gray-300 bg-paper p-2 font-mono text-xs" />
                              : <input type="password" name={`secret.${f}`} autoComplete="new-password" placeholder={have.has(f) ? t("keepBlank") : ""} className={input} />}
                            {have.has(f) && <span className="flex items-center gap-1 text-xs text-gray-500"><input type="checkbox" name="clear" value={f} /> {t("clear")}</span>}
                          </label>
                        ))}
                      </div>
                    </AdminForm>
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---------- 手续费 ---------- */}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("fees")}</h2>
        <p className="text-sm text-gray-700">{t("feesHint")}</p>
        <AdminForm action={saveMethodFeesAction} submitLabel={tc("save")}>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-gray-500">
              <tr><th className="py-1">{tm("method")}</th><th>{t("feePercent")}</th><th>{t("feeFixed")}</th></tr>
            </thead>
            <tbody>
              {((fees ?? []) as FeeRow[]).map((f) => (
                <tr key={f.method} className="border-t border-gray-100">
                  <td className="py-2">{tm(`m.${f.method}`)}</td>
                  <td><input name={`pct.${f.method}`} type="number" step="0.01" min="0" max="19.99" defaultValue={Math.round(Number(f.fee_percent) * 10000) / 100} className={`${input} w-24`} /> %</td>
                  <td><input name={`fixed.${f.method}`} type="number" step="0.01" min="0" defaultValue={Number(f.fee_fixed_usd)} className={`${input} w-24`} /> USD</td>
                </tr>
              ))}
            </tbody>
          </table>
        </AdminForm>
      </section>

      {/* ---------- 税率 ---------- */}
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-medium">{t("tax")}</h2>
        <p className="border border-ink p-3 text-sm">■ {t("taxWarning")}</p>
        <ul className="flex flex-col gap-3">
          {allCountries.map((c) => (
            <li key={c.code} className="border border-gray-100 bg-paper p-4">
              <AdminForm action={saveCountryTaxAction} submitLabel={tc("save")}>
                <input type="hidden" name="code" value={c.code} />
                <div className="grid gap-3 tablet:grid-cols-[80px_1fr_1fr]">
                  <span className="self-center font-medium">{c.code} · {c.currency}</span>
                  <label className="flex flex-col gap-1 text-sm"><span className="text-gray-700">{t("taxLabel")}</span>
                    <input name="label" defaultValue={c.tax_label ?? ""} placeholder="VAT" className={input} /></label>
                  <label className="flex flex-col gap-1 text-sm"><span className="text-gray-700">{t("taxRate")}</span>
                    <input name="rate" type="number" step="0.01" min="0" max="99" defaultValue={Math.round(Number(c.tax_rate ?? 0) * 10000) / 100} className={input} /></label>
                </div>
                <label className="flex flex-col gap-1 text-sm"><span className="text-gray-700">{t("taxNote")}</span>
                  <input name="note" defaultValue={c.tax_note ?? ""} className={input} /></label>
              </AdminForm>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
