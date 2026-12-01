"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Badge } from "@/components/ui/Badge";
import { useToast } from "@/components/ui/Toast";
import {
  createOrderForCustomer,
  customer360,
  saveAddress,
  searchCustomers,
  searchSkus,
  type CustomerHit,
  type SkuHit,
} from "@/app/[locale]/(cs)/cs/(desk)/orders/new/actions";

type Line = SkuHit & { qty: number };
type C360 = { order_count?: number; total_usd?: number; total_meters?: number; products?: unknown[] };

/**
 * 客服代客下单。
 *
 * 流程：找客户（姓名/公司/电话模糊匹配）→ 看客户 360 → 填/存收货地址 → 选货 → 提交。
 * 金额一律由 fn_create_order 在数据库按当前售价重算，这里显示的小计只是给客服看的估算。
 */
export function NewOrderClient() {
  const t = useTranslations("csOrderForm");
  const tp = useTranslations("payment");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<CustomerHit[]>([]);
  const [customer, setCustomer] = useState<CustomerHit | null>(null);
  const [c360, setC360] = useState<C360 | null>(null);

  const [consignee, setConsignee] = useState({ name: "", phone: "", address: "", city: "", postal_code: "", tax_id: "" });
  const [saveToBook, setSaveToBook] = useState(true);

  const [skuQuery, setSkuQuery] = useState("");
  const [skuHits, setSkuHits] = useState<SkuHit[]>([]);
  const [lines, setLines] = useState<Line[]>([]);
  const [plan, setPlan] = useState<"full" | "deposit30" | "deposit50">("full");
  const [error, setError] = useState<string | null>(null);

  const errText = (code: string) => (te.has(code) ? te(code) : code);
  const estimated = lines.reduce((sum, l) => sum + l.qty * Number(l.sell_price_usd), 0);

  const doSearchCustomer = () => {
    setError(null);
    startTransition(async () => {
      const result = await searchCustomers(query);
      if (!result.ok) return setError(errText(result.error));
      setHits(result.data);
    });
  };

  const pickCustomer = (hit: CustomerHit) => {
    setCustomer(hit);
    setHits([]);
    startTransition(async () => {
      const result = await customer360(hit.id);
      setC360(result.ok ? (result.data as unknown as C360) : null);
    });
  };

  const doSearchSku = () => {
    setError(null);
    startTransition(async () => {
      const result = await searchSkus(skuQuery);
      if (!result.ok) return setError(errText(result.error));
      setSkuHits(result.data);
    });
  };

  const addLine = (sku: SkuHit) => {
    setLines((rows) =>
      rows.some((r) => r.sku_id === sku.sku_id)
        ? rows
        : [...rows, { ...sku, qty: Number(sku.moq) || 1 }],
    );
  };

  const submit = () => {
    setError(null);
    if (!customer) return setError(t("pickCustomerFirst"));
    if (lines.length === 0) return setError(t("addItemFirst"));
    if (!consignee.name.trim() || !consignee.phone.trim() || !consignee.address.trim()) {
      return setError(errText("consignee_invalid"));
    }

    startTransition(async () => {
      if (saveToBook) {
        const saved = await saveAddress({ customerId: customer.id, consignee, isDefault: false });
        if (!saved.ok) {
          setError(errText(saved.error));
          return;
        }
      }

      const result = await createOrderForCustomer({
        customerId: customer.id,
        country: customer.country_code ?? "",
        plan,
        consignee,
        items: lines.map((l) => ({ sku_id: l.sku_id, qty: l.qty })),
      });
      if (!result.ok) {
        setError(errText(result.error));
        return;
      }
      toast(t("created"));
      setLines([]);
      setConsignee({ name: "", phone: "", address: "", city: "", postal_code: "", tax_id: "" });
    });
  };

  return (
    <div className="flex flex-col gap-8">
      {/* 1. 找客户 */}
      <section className="flex flex-col gap-3">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("step1")}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <Input
            name="customerQuery"
            label={t("searchCustomer")}
            placeholder={t("searchCustomerHint")}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Button disabled={pending} onClick={doSearchCustomer}>
            {t("search")}
          </Button>
        </div>

        {hits.length > 0 && (
          <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
            {hits.map((hit) => (
              <li key={hit.id}>
                <button
                  onClick={() => pickCustomer(hit)}
                  className="flex w-full flex-wrap items-center justify-between gap-2 p-3 text-left hover:bg-gray-50"
                >
                  <span className="flex flex-col gap-0.5">
                    <span className="text-sm">{hit.company || hit.full_name || hit.id}</span>
                    <span className="text-xs text-gray-500">
                      {hit.full_name ?? "—"} · {hit.phone ?? "—"} · {hit.country_code ?? "—"}
                    </span>
                  </span>
                  <span className="text-xs text-gray-500 tabular-nums">
                    {t("orders")} {hit.order_count} · US${Number(hit.total_usd).toFixed(2)} · {Number(hit.total_meters)}{" "}
                    m
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {customer && (
          <div className="flex flex-col gap-2 border border-ink p-3">
            <span className="text-sm font-medium">{customer.company || customer.full_name}</span>
            <div className="flex flex-wrap gap-2 text-xs text-gray-600">
              <Badge tone="todo">
                {t("orders")} {c360?.order_count ?? customer.order_count}
              </Badge>
              <Badge tone="todo">
                {t("amount")} US${Number(c360?.total_usd ?? customer.total_usd).toFixed(2)}
              </Badge>
              <Badge tone="todo">
                {t("meters")} {Number(c360?.total_meters ?? customer.total_meters)} m
              </Badge>
            </div>
            {Array.isArray(c360?.products) && c360.products.length > 0 && (
              <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
                {(c360.products as { sku_code: string; qty: number; unit: string }[]).map((p) => (
                  <li key={p.sku_code}>
                    {p.sku_code} · {Number(p.qty)} {p.unit}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      {/* 2. 收货地址 */}
      <section className="flex flex-col gap-3">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("step2")}</h2>
        <div className="grid grid-cols-1 gap-3 desktop:grid-cols-2">
          <Input name="name" label={t("consigneeName")} value={consignee.name} onChange={(e) => setConsignee({ ...consignee, name: e.target.value })} />
          <Input name="phone" label={t("consigneePhone")} value={consignee.phone} onChange={(e) => setConsignee({ ...consignee, phone: e.target.value })} />
          <Input name="city" label={t("consigneeCity")} value={consignee.city} onChange={(e) => setConsignee({ ...consignee, city: e.target.value })} />
          <Input name="postal" label={t("consigneePostal")} value={consignee.postal_code} onChange={(e) => setConsignee({ ...consignee, postal_code: e.target.value })} />
          <Input name="taxId" label={t("consigneeTax")} value={consignee.tax_id} onChange={(e) => setConsignee({ ...consignee, tax_id: e.target.value })} />
        </div>
        <Input name="address" label={t("consigneeAddress")} value={consignee.address} onChange={(e) => setConsignee({ ...consignee, address: e.target.value })} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={saveToBook} onChange={(e) => setSaveToBook(e.target.checked)} />
          {t("saveToBook")}
        </label>
      </section>

      {/* 3. 选货 */}
      <section className="flex flex-col gap-3">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("step3")}</h2>
        <div className="flex flex-wrap items-end gap-2">
          <Input
            name="skuQuery"
            label={t("searchSku")}
            placeholder={t("searchSkuHint")}
            value={skuQuery}
            onChange={(e) => setSkuQuery(e.target.value)}
          />
          <Button disabled={pending} onClick={doSearchSku}>
            {t("search")}
          </Button>
        </div>

        {skuHits.length > 0 && (
          <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200">
            {skuHits.map((sku) => (
              <li key={sku.sku_id} className="flex items-center justify-between gap-2 p-3">
                <span className="flex flex-col gap-0.5 text-sm">
                  <span>{sku.product_name}</span>
                  <span className="text-xs text-gray-500">
                    {sku.sku_code} · {t("moq")} {Number(sku.moq)} {sku.unit} · US${Number(sku.sell_price_usd).toFixed(2)}/
                    {sku.unit}
                  </span>
                </span>
                <Button variant="outline" onClick={() => addLine(sku)}>
                  {t("add")}
                </Button>
              </li>
            ))}
          </ul>
        )}

        {lines.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-gray-700">
                  <th className="py-2 pr-4 font-normal">{t("item")}</th>
                  <th className="py-2 pr-4 font-normal">{t("qty")}</th>
                  <th className="py-2 pr-4 font-normal">{t("subtotal")}</th>
                  <th className="py-2 font-normal" />
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => (
                  <tr key={line.sku_id} className="border-b border-gray-100">
                    <td className="py-2 pr-4">
                      {line.product_name}
                      <span className="ml-2 text-xs text-gray-500">{line.sku_code}</span>
                    </td>
                    <td className="py-2 pr-4">
                      <input
                        type="number"
                        min={Number(line.moq) || 1}
                        value={line.qty}
                        onChange={(e) =>
                          setLines((rows) =>
                            rows.map((r) => (r.sku_id === line.sku_id ? { ...r, qty: Number(e.target.value) } : r)),
                          )
                        }
                        className="min-h-touch w-24 rounded-field border border-gray-300 px-2 tabular-nums"
                      />
                      <span className="ml-1 text-xs text-gray-500">{line.unit}</span>
                    </td>
                    <td className="py-2 pr-4 tabular-nums">
                      US${(line.qty * Number(line.sell_price_usd)).toFixed(2)}
                    </td>
                    <td className="py-2">
                      <Button variant="text" onClick={() => setLines((rows) => rows.filter((r) => r.sku_id !== line.sku_id))}>
                        {t("remove")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className="py-2 pr-4 text-gray-500" colSpan={2}>
                    {t("estimated")}
                  </td>
                  <td className="py-2 tabular-nums">US${estimated.toFixed(2)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </section>

      {/* 4. 方案与提交 */}
      <section className="flex flex-col gap-3">
        <h2 className="border-b border-ink pb-2 text-lg font-medium">{t("step4")}</h2>
        <Select
          name="plan"
          label={t("plan")}
          value={plan}
          onChange={(e) => setPlan(e.target.value as typeof plan)}
          options={[
            { value: "full", label: tp("plan.full") },
            { value: "deposit30", label: tp("plan.deposit30") },
            { value: "deposit50", label: tp("plan.deposit50") },
          ]}
        />
        <p className="text-xs text-gray-500">{t("amountHint")}</p>
        {error && <p className="border-2 border-ink px-3 py-2 text-sm">■ {error}</p>}
        <div>
          <Button disabled={pending} onClick={submit}>
            {pending ? t("submitting") : t("submit")}
          </Button>
        </div>
      </section>
    </div>
  );
}
