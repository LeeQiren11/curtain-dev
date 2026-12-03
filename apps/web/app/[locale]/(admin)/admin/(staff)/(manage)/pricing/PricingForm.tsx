"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { addFxRate, deletePricingRule, upsertPricingRule, type PricingActionResult } from "@/lib/pricing/actions";
import type { I18nText } from "@/lib/i18n/pick";
import { pick } from "@/lib/i18n/pick";
import { useLocale } from "next-intl";
import type { Locale } from "@/lib/i18n/config";

const CATEGORY_OPTIONS = [
  { value: "", label: "" },
  { value: "curtain", label: "curtain" },
  { value: "sheer", label: "sheer" },
  { value: "sofa", label: "sofa" },
];

type FactoryOpt = { id: string; code: string; name: I18nText };

const initial: PricingActionResult = { ok: true };

/**
 * 定价管理表单（T08）。三种形态：
 * - 默认：新增/更新加价规则
 * - deleteOnly：只渲染删除按钮（配合列表每一行）
 * - fxOnly：新增汇率
 */
export function PricingForm({ factories = [], id, deleteOnly, fxOnly }: {
  factories?: FactoryOpt[];
  id?: string;
  deleteOnly?: boolean;
  fxOnly?: boolean;
}) {
  const t = useTranslations("pricing");
  const tc = useTranslations("category");
  const locale = useLocale() as Locale;
  const [state, formAction, pending] = useActionState(
    fxOnly ? addFxRate : deleteOnly ? deletePricingRule : upsertPricingRule,
    initial,
  );

  const errorText = (code: string) => (t.has(`errors.${code}`) ? t(`errors.${code}`) : t("errors.save_failed"));
  const submitted = pending === false && state !== initial;

  if (deleteOnly) {
    return (
      <form action={formAction} className="inline">
        <input type="hidden" name="id" value={id} />
        <Button type="submit" variant="text" disabled={pending} className="text-gray-700">
          {t("delete")}
        </Button>
      </form>
    );
  }

  if (fxOnly) {
    return (
      <form action={formAction} className="flex flex-wrap items-end gap-3">
        <Select
          name="quote"
          label={t("quote")}
          options={[
            { value: "CNY", label: "CNY" },
            { value: "VND", label: "VND" },
            { value: "IDR", label: "IDR" },
          ]}
        />
        <Input name="rate" label={t("rate")} type="number" step="0.000001" min="0" />
        <Button type="submit" disabled={pending}>{t("addRate")}</Button>
        {!state.ok && <span className="text-sm text-gray-700">{errorText(state.error)}</span>}
      </form>
    );
  }

  return (
    <form action={formAction} className="flex flex-wrap items-end gap-3">
      <Select
        name="factoryId"
        label={t("factoryId")}
        options={[
          { value: "", label: t("global") },
          ...factories.map((f) => ({ value: f.id, label: `${f.code} · ${pick(f.name, locale)}` })),
        ]}
      />
      <Select
        name="category"
        label={t("category")}
        options={CATEGORY_OPTIONS.map((c) => ({ value: c.value, label: c.value ? tc(c.value as "curtain" | "sheer" | "sofa") : t("global") }))}
      />
      <Input name="markupRate" label={t("markupRate")} type="number" step="0.0001" min="0" placeholder="0.12" />
      <Button type="submit" disabled={pending}>{t("addRule")}</Button>
      {submitted && state.ok && <span className="text-sm text-gray-700">{t("saved")}</span>}
      {!state.ok && <span className="text-sm text-gray-700">{errorText(state.error)}</span>}
    </form>
  );
}
