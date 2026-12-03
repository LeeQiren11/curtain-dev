"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { createQuoteAction, type CustomerHit } from "@/lib/cs/quote-actions";
import { CustomerPicker } from "./CustomerPicker";
import { LineItems, type Line, type PickSku } from "./LineItems";

/** 生成报价单（12.6）：选客户（可选）、国家、SKU 与数量 → 数据库按售价生成报价，返回客户在线查看链接 */
export function QuoteBuilder({ skus, countries, initialCustomer = null }: {
  skus: PickSku[]; countries: { code: string; label: string }[]; initialCustomer?: CustomerHit | null;
}) {
  const t = useTranslations("csTools");
  const te = useTranslations("errors");
  const router = useRouter();
  const [customer, setCustomer] = useState<CustomerHit | null>(initialCustomer);
  const [country, setCountry] = useState(initialCustomer?.country_code ?? countries[0]?.code ?? "");
  const [lines, setLines] = useState<Line[]>([]);
  const [days, setDays] = useState(14);
  const [note, setNote] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [link, setLink] = useState<{ url: string; no: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const submit = () => {
    setError(null);
    start(async () => {
      const res = await createQuoteAction({ customerId: customer?.id ?? null, country, items: lines, validDays: days, note });
      if (!res.ok) { setError(te.has(res.error) ? te(res.error) : te("unknown_error")); return; }
      const url = `${window.location.origin}/${document.documentElement.lang || "zh"}/quote/${res.shareToken}`;
      setLink({ url, no: res.quoteNo });
      setLines([]);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-col gap-4 border border-gray-100 bg-paper p-4">
      <h2 className="text-lg font-medium">{t("newQuote")}</h2>
      <CustomerPicker value={customer} optional onChange={(c) => { setCustomer(c); if (c?.country_code) setCountry(c.country_code); }} />
      <div className="grid gap-3 tablet:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">{t("country")}</span>
          <select value={country} onChange={(e) => setCountry(e.target.value)} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm">
            {countries.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">{t("validDays")}</span>
          <input type="number" min={1} max={60} value={days} onChange={(e) => setDays(Number(e.target.value) || 14)} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">{t("note")}</span>
          <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
        </label>
      </div>
      <LineItems skus={skus} lines={lines} onChange={setLines} />
      <p className="text-xs text-gray-500">{t("priceLocked")}</p>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={submit} disabled={pending || lines.length === 0 || !country} className="min-h-touch bg-ink px-5 text-sm text-paper disabled:opacity-40">
          {pending ? t("saving") : t("createQuote")}
        </button>
        {error && <span role="alert" className="text-sm">■ {error}</span>}
      </div>
      {link && (
        <div role="status" className="flex flex-col gap-2 border border-accent-soft bg-sand p-3 text-sm">
          <span>● {t("quoteCreated", { no: link.no })}</span>
          <div className="flex flex-wrap items-center gap-2">
            <input readOnly value={link.url} className="min-h-[40px] flex-1 border border-gray-300 bg-paper px-2 text-xs" onFocus={(e) => e.currentTarget.select()} />
            <button type="button" className="min-h-[40px] border border-ink px-3 text-xs"
              onClick={async () => { try { await navigator.clipboard.writeText(link.url); setCopied(true); } catch { /* 用户可手动复制 */ } }}>
              {copied ? t("copied") : t("copyLink")}
            </button>
          </div>
          <span className="text-xs text-gray-500">{t("sendLinkHint")}</span>
        </div>
      )}
    </div>
  );
}
