import { getTranslations, setRequestLocale } from "next-intl/server";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import type { Locale } from "@/lib/i18n/config";
import { PricingForm } from "./PricingForm";

// 加价规则与汇率管理 — 任务 T08（只读数据在此，写操作走 Server Action + PricingForm）
export default async function PricingPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("pricing");
  const tc = await getTranslations("category");

  const db = await createClient();

  // 加价规则（含厂家 code，用于展示「厂家」级规则）
  const { data: rules } = await db
    .from("pricing_rules")
    .select("id, factory_id, category, markup_rate, factories(code, name)")
    .order("created_at", { ascending: false });

  // 汇率表（每个 quote 取最新一条 + 全部历史）
  const { data: fx } = await db.from("fx_rates").select("id, quote, rate, effective_at, source").order("effective_at", { ascending: false }).limit(30);
  // 可手动录入的币种：CNY（决定 USD 售价）+ 已开放国家的客户币种（每天自动更新，手动录入会覆盖到下一次自动更新）
  const { data: cur } = await db.from("countries").select("currency").eq("enabled", true);
  const fxCurrencies = ["CNY", ...new Set((cur ?? []).map((c) => c.currency).filter((c) => c && c !== "USD" && c !== "CNY"))];

  // 厂家下拉选项（用于「厂家」级规则）
  const { data: factories } = await db.from("factories").select("id, code, name").order("code");

  return (
    <div className="flex flex-col gap-8">
      <h1 className="text-xl font-medium">{t("title")}</h1>

      {/* 加价规则 */}
      <section className="flex flex-col gap-4">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("markupRules")}</h2>

        <PricingForm factories={(factories ?? []).map((f) => ({ id: f.id, code: f.code ?? "", name: asI18n(f.name) }))} />

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{t("scope")}</th>
                <th className="py-2 pr-4 font-normal">{t("markupRate")}</th>
                <th className="py-2 font-normal" />
              </tr>
            </thead>
            <tbody>
              {(rules ?? []).map((r) => {
                const factory = r.factories;
                let scope: string;
                if (r.factory_id && r.category) scope = `${pick(asI18n(factory?.name), l) || factory?.code || r.factory_id} · ${tc(r.category as "curtain" | "sheer" | "sofa")}`;
                else if (r.factory_id) scope = pick(asI18n(factory?.name), l) || factory?.code || r.factory_id;
                else if (r.category) scope = tc(r.category as "curtain" | "sheer" | "sofa");
                else scope = t("global");
                return (
                  <tr key={r.id} className="border-b border-gray-100">
                    <td className="py-2 pr-4">{scope}</td>
                    <td className="py-2 pr-4 tabular-nums">{(Number(r.markup_rate) * 100).toFixed(2)}%</td>
                    <td className="py-2">
                      <PricingForm id={r.id ?? ""} deleteOnly />
                    </td>
                  </tr>
                );
              })}
              {(rules ?? []).length === 0 && (
                <tr>
                  <td className="py-2 text-gray-700" colSpan={4}>{t("markupRules")} —</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* 汇率表 */}
      <section className="flex flex-col gap-4">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("fxRates")}</h2>

        <p className="text-sm text-gray-700">{t("fxAutoNote")}</p>
        <PricingForm factories={[]} fxOnly fxCurrencies={fxCurrencies} />

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-gray-700">
                <th className="py-2 pr-4 font-normal">{t("quote")}</th>
                <th className="py-2 pr-4 font-normal">{t("rate")}</th>
                <th className="py-2 pr-4 font-normal">{t("effectiveAt")}</th>
                <th className="py-2 font-normal">{t("fxSource")}</th>
              </tr>
            </thead>
            <tbody>
              {(fx ?? []).map((r) => (
                <tr key={r.id} className="border-b border-gray-100">
                  <td className="py-2 pr-4">{r.quote}</td>
                  <td className="py-2 pr-4 tabular-nums">{Number(r.rate).toFixed(6)}</td>
                  <td className="py-2 pr-4 tabular-nums">{r.effective_at ? new Date(r.effective_at).toLocaleString() : "—"}</td>
                  <td className="py-2 text-xs text-gray-700">{r.source === "manual" ? t("fxManual") : r.source}</td>
                </tr>
              ))}
              {(fx ?? []).length === 0 && (
                <tr>
                  <td className="py-2 text-gray-700" colSpan={4}>{t("fxRates")} —</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
