"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { findCustomersAction, type CustomerHit } from "@/lib/cs/quote-actions";

/** 查找客户（邮箱、姓名、公司、电话）。客服只能查到本人负责国家的客户（fn_cs_find_customers）。 */
export function CustomerPicker({ value, onChange, optional = false }: {
  value: CustomerHit | null; onChange: (c: CustomerHit | null) => void; optional?: boolean;
}) {
  const t = useTranslations("csTools");
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<CustomerHit[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (q.trim().length < 2) return;
    let alive = true;
    const timer = window.setTimeout(async () => {
      setBusy(true);
      const rows = await findCustomersAction(q);
      if (alive) { setHits(rows); setBusy(false); }
    }, 300);
    return () => { alive = false; window.clearTimeout(timer); };
  }, [q]);

  if (value) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 border border-gray-200 bg-paper p-3 text-sm">
        <span>
          <span className="font-medium">{value.full_name || value.email}</span>
          <span className="block text-xs text-gray-500">{[value.email, value.company, value.phone, value.country_code].filter(Boolean).join(" · ")}</span>
        </span>
        <button type="button" onClick={() => onChange(null)} className="text-xs underline">{t("changeCustomer")}</button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-gray-700">{t("customer")}{optional ? ` (${t("optional")})` : " *"}</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("customerPlaceholder")}
          className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
      </label>
      {busy && <span className="text-xs text-gray-500">{t("searching")}</span>}
      {!busy && q.trim().length >= 2 && hits.length === 0 && <span className="text-xs text-gray-500">{t("noCustomer")}</span>}
      {q.trim().length >= 2 && hits.length > 0 && (
        <ul className="flex flex-col divide-y divide-gray-100 border border-gray-200 bg-paper">
          {hits.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => { onChange(c); setQ(""); }} className="flex w-full flex-col p-2 text-left text-sm hover:bg-sand">
                <span>{c.full_name || c.email}</span>
                <span className="text-xs text-gray-500">{[c.email, c.company, c.phone, c.country_code].filter(Boolean).join(" · ")}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
