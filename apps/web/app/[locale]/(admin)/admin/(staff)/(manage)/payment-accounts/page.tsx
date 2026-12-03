import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageHeader } from "@/components/site/PageHero";
import { AdminForm } from "@/components/backoffice/AdminForm";
import { CheckField, I18nFields, ImageField, TextField } from "@/components/backoffice/Fields";
import { createClient } from "@/lib/supabase/server";
import { asI18n, pick } from "@/lib/i18n/pick";
import { isUsableAccount, type AccountRow } from "@/lib/payments/accounts";
import { savePaymentAccountAction } from "@/lib/admin/cms-actions";
import { xtransferApiConfigured, xtransferMode } from "@/lib/payments/xtransfer";
import type { Locale } from "@/lib/i18n/config";

type Acc = {
  id: string; country_code: string; type: string; label: unknown; account_name: string | null; account_no: string | null;
  qr_image_url: string | null; currency: string; details: unknown; is_active: boolean;
};

async function AccountFields({ acc }: { acc?: Acc }) {
  const t = await getTranslations("cmsAdmin");
  const d = (acc?.details ?? {}) as Record<string, string>;
  return (
    <>
      {acc && <input type="hidden" name="id" value={acc.id} />}
      <div className="grid gap-3 tablet:grid-cols-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">{t("pay.country")}</span>
          <select name="country_code" defaultValue={acc?.country_code ?? "VN"} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2">
            {["VN", "ID", "MY", "TH"].map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-700">{t("pay.type")}</span>
          <select name="type" defaultValue={acc?.type ?? "bank"} className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2">
            <option value="bank">{t("pay.typeBank")}</option>
            <option value="qr">{t("pay.typeQr")}</option>
          </select>
        </label>
        <TextField name="currency" label={t("pay.currency")} value={acc?.currency ?? "USD"} required />
        <TextField name="details.provider" label={t("pay.provider")} value={d.provider ?? "xtransfer"} hint="xtransfer / bank" />
      </div>
      <I18nFields name="label" label={t("pay.label")} value={asI18n(acc?.label)} />
      <div className="grid gap-3 tablet:grid-cols-2">
        <TextField name="account_name" label={t("pay.accountName")} value={acc?.account_name} />
        <TextField name="account_no" label={t("pay.accountNo")} value={acc?.account_no} />
        <TextField name="details.bank_name" label={t("pay.bankName")} value={d.bank_name} />
        <TextField name="details.swift" label="SWIFT / BIC" value={d.swift} />
        <TextField name="details.bank_address" label={t("pay.bankAddress")} value={d.bank_address} />
        <TextField name="details.beneficiary_address" label={t("pay.beneficiaryAddress")} value={d.beneficiary_address} />
        <TextField name="details.remark" label={t("pay.remark")} value={d.remark} />
      </div>
      <ImageField name="qr" label={t("pay.qr")} current={acc?.qr_image_url} />
      <CheckField name="is_active" label={t("fields.active")} checked={acc ? acc.is_active : true} />
    </>
  );
}

// 收款账户（XTransfer）：客服审核订单时从这里选择账户，系统把账户信息与订单一起生成给客户
export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const l = locale as Locale;
  setRequestLocale(locale);
  const t = await getTranslations("cmsAdmin");
  const tb = await getTranslations("backoffice");
  const db = await createClient();
  const { data } = await db.from("payment_accounts")
    .select("id, country_code, type, label, account_name, account_no, qr_image_url, currency, details, is_active")
    .order("country_code");
  const accounts = (data ?? []) as Acc[];
  return (
    <div className="flex flex-col gap-6">
      <PageHeader crumbs={[{ href: "/admin", label: tb("nav.dashboard") }, { label: tb("nav.adminPaymentAccounts") }]}
        title={tb("nav.adminPaymentAccounts")} meta={t("pay.intro")} />
      <p className="border border-gray-100 bg-sand p-4 text-sm">
        XTransfer · {t("pay.mode")}: <b>{xtransferMode() === "api" && xtransferApiConfigured() ? "API" : t("pay.modeManual")}</b> — {t("pay.modeHint")}
      </p>
      <ul className="flex flex-col gap-3">
        {accounts.map((a) => {
          const usable = isUsableAccount(a as unknown as AccountRow);
          return (
            <li key={a.id} className="border border-gray-100 bg-paper">
              <details>
                <summary className="flex min-h-touch cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                  <span>{a.country_code} · {pick(asI18n(a.label), l) || a.account_name} · <span className="font-mono">{a.account_no ?? "QR"}</span></span>
                  <span className="text-xs text-gray-500">
                    {a.is_active ? `● ${t("active")}` : `○ ${t("inactive")}`} · {usable ? t("pay.usable") : `■ ${t("pay.notUsable")}`}
                  </span>
                </summary>
                <div className="border-t border-gray-100 p-4">
                  <AdminForm action={savePaymentAccountAction} submitLabel={t("save")}><AccountFields acc={a} /></AdminForm>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      <section className="flex flex-col gap-3 border border-dashed border-gray-300 bg-paper p-5">
        <h2 className="text-base font-medium">{t("addNew")}</h2>
        <AdminForm action={savePaymentAccountAction} submitLabel={t("create")}><AccountFields /></AdminForm>
      </section>
    </div>
  );
}
