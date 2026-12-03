"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { createAssistedOrderAction, type CustomerHit } from "@/lib/cs/quote-actions";
import { CustomerPicker } from "./CustomerPicker";
import { LineItems, type Line, type PickSku } from "./LineItems";

const PLANS = ["full", "deposit30", "deposit50"] as const;
const input = "min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm";

/**
 * 代客下单（12.6）：选客户 → 选 SKU 与数量 → 收货信息 → 付款方式（全款或定金）。
 * 调用同一个 fn_create_order，金额由数据库计算；下单后进入客服审核，审核通过才生成收款信息。
 */
export function AssistedOrderForm({ skus, countries, initialCustomer = null }: {
  skus: PickSku[]; countries: { code: string; label: string }[]; initialCustomer?: CustomerHit | null;
}) {
  const t = useTranslations("csTools");
  const tp = useTranslations("payment");
  const tcart = useTranslations("cart");
  const te = useTranslations("errors");
  const router = useRouter();
  const [customer, setCustomer] = useState<CustomerHit | null>(initialCustomer);
  const [country, setCountry] = useState(initialCustomer?.country_code ?? countries[0]?.code ?? "");
  const [plan, setPlan] = useState<(typeof PLANS)[number]>("full");
  const [lines, setLines] = useState<Line[]>([]);
  const [c, setC] = useState({ name: initialCustomer?.full_name ?? "", phone: initialCustomer?.phone ?? "", address: "", city: "", postal_code: "", tax_id: "" });
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const pickCustomer = (h: CustomerHit | null) => {
    setCustomer(h);
    if (h) {
      if (h.country_code) setCountry(h.country_code);
      setC((x) => ({ ...x, name: x.name || h.full_name || "", phone: x.phone || h.phone || "" }));
    }
  };

  const submit = () => {
    setError(null);
    if (!customer) { setError(te("customer_id_required")); return; }
    start(async () => {
      const res = await createAssistedOrderAction({ customerId: customer.id, country, plan, items: lines, consignee: c });
      if (!res.ok) { setError(te.has(res.error) ? te(res.error) : te("unknown_error")); return; }
      router.push(`/cs/review/${res.orderId}`);
    });
  };

  const field = (k: keyof typeof c, label: string, required = true) => (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-gray-700">{label}{required ? " *" : ""}</span>
      <input value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} className={input} />
    </label>
  );

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3 border border-gray-100 bg-paper p-4">
        <h2 className="text-lg font-medium">1. {t("customer")}</h2>
        <CustomerPicker value={customer} onChange={pickCustomer} />
      </section>
      <section className="flex flex-col gap-3 border border-gray-100 bg-paper p-4">
        <h2 className="text-lg font-medium">2. {t("items")}</h2>
        <LineItems skus={skus} lines={lines} onChange={setLines} />
      </section>
      <section className="flex flex-col gap-3 border border-gray-100 bg-paper p-4">
        <h2 className="text-lg font-medium">3. {tcart("consignee")}</h2>
        <div className="grid gap-3 tablet:grid-cols-2">
          {field("name", tcart("name"))}{field("phone", tcart("phone"))}
          {field("address", tcart("address"))}{field("city", tcart("city"))}
          {field("postal_code", tcart("postalCode"), false)}{field("tax_id", tcart("taxId"), false)}
        </div>
      </section>
      <section className="flex flex-col gap-3 border border-gray-100 bg-paper p-4">
        <h2 className="text-lg font-medium">4. {tcart("plan")}</h2>
        <div className="grid gap-3 tablet:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">{t("country")}</span>
            <select value={country} onChange={(e) => setCountry(e.target.value)} className={input}>
              {countries.map((x) => <option key={x.code} value={x.code}>{x.label}</option>)}
            </select>
          </label>
          <fieldset className="flex flex-col gap-1 text-sm">
            <legend className="text-gray-700">{t("plan")}</legend>
            <div className="flex flex-wrap gap-2">
              {PLANS.map((p) => (
                <label key={p} className={`flex min-h-[40px] cursor-pointer items-center gap-2 border px-3 ${plan === p ? "border-ink" : "border-gray-300"}`}>
                  <input type="radio" name="plan" value={p} checked={plan === p} onChange={() => setPlan(p)} />{tp(`plan.${p}`)}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={submit} disabled={pending || lines.length === 0} className="min-h-touch bg-ink px-6 text-sm text-paper disabled:opacity-40">
          {pending ? t("saving") : t("createOrder")}
        </button>
        <span className="text-xs text-gray-500">{t("orderHint")}</span>
        {error && <span role="alert" className="text-sm">■ {error}</span>}
      </div>
    </div>
  );
}
