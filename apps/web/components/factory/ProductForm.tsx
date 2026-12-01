"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { publicEnv } from "@/lib/env.public";
import { CONTENT_LOCALES, PRODUCT_CATEGORIES, type ProductInput, type SkuInput } from "@/lib/factory/products";
import { submitProduct } from "@/app/[locale]/(factory)/factory/products/actions";

const EMPTY_SKU: SkuInput = {
  skuCode: "",
  color: {},
  widthCm: null,
  weightGsm: null,
  moq: 1,
  unit: "meter",
  leadTimeDays: null,
  images: [],
  factoryPriceCny: 0,
};

function num(value: string): number | null {
  const n = Number(value);
  return Number.isFinite(n) && value.trim() !== "" ? n : null;
}

/**
 * 工厂提交产品（T07A）。提交后状态由数据库置为 pending_review，工厂不能自行发布。
 * 图片走统一上传接口 /api/upload（服务端校验魔数与大小），只把公开桶地址存进 cover_url。
 */
export function ProductForm({ onDone }: { onDone?: () => void }) {
  const t = useTranslations("factory");
  const tc = useTranslations("category");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const [category, setCategory] = useState<string>(PRODUCT_CATEGORIES[0]);
  const [name, setName] = useState<Record<string, string>>({});
  const [description, setDescription] = useState<Record<string, string>>({});
  const [coverUrl, setCoverUrl] = useState<string>("");
  const [skus, setSkus] = useState<SkuInput[]>([{ ...EMPTY_SKU }]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errorText = (code: string) => (te.has(code) ? te(code) : te("unknown_error"));

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("purpose", "productImages");
      const res = await fetch("/api/upload", { method: "POST", body });
      if (!res.ok) {
        const json = (await res.json().catch(() => ({}))) as { error?: string };
        setError(errorText(json.error ?? "upload_type_not_allowed"));
        return;
      }
      const json = (await res.json()) as { bucket: string; path: string };
      setCoverUrl(`${publicEnv.supabaseUrl}/storage/v1/object/public/${json.bucket}/${json.path}`);
    } finally {
      setUploading(false);
    }
  }

  function updateSku(index: number, patch: Partial<SkuInput>) {
    setSkus((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  }

  function onSubmit() {
    setError(null);
    const payload: ProductInput = { category, name, description, coverUrl: coverUrl || null, skus };
    startTransition(async () => {
      const result = await submitProduct(payload);
      if (!result.ok) {
        setError(errorText(result.error));
        return;
      }
      toast(t("submitted"));
      setName({});
      setDescription({});
      setCoverUrl("");
      setSkus([{ ...EMPTY_SKU }]);
      onDone?.();
    });
  }

  return (
    <form action={onSubmit} className="flex flex-col gap-5">
      <Select
        name="category"
        label={t("category")}
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        options={PRODUCT_CATEGORIES.map((c) => ({ value: c, label: tc(c) }))}
      />

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm text-gray-700">{t("name")}</legend>
        {CONTENT_LOCALES.map((locale) => (
          <Input
            key={`name-${locale}`}
            name={`name_${locale}`}
            label={t(`lang.${locale}`)}
            required={locale === "zh"}
            value={name[locale] ?? ""}
            onChange={(e) => setName((prev) => ({ ...prev, [locale]: e.target.value }))}
          />
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm text-gray-700">{t("description")}</legend>
        {CONTENT_LOCALES.map((locale) => (
          <label key={`desc-${locale}`} className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">{t(`lang.${locale}`)}</span>
            <textarea
              name={`description_${locale}`}
              rows={2}
              value={description[locale] ?? ""}
              onChange={(e) => setDescription((prev) => ({ ...prev, [locale]: e.target.value }))}
              className="rounded-field border border-gray-300 bg-paper px-3 py-2 text-base text-ink focus:border-ink focus:outline-none"
            />
          </label>
        ))}
      </fieldset>

      <div className="flex flex-col gap-2">
        <span className="text-sm text-gray-700">{t("cover")}</span>
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleUpload(file);
          }}
          className="text-sm"
        />
        <span className="text-xs text-gray-500">{uploading ? t("uploading") : t("uploadHint")}</span>
        {coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={coverUrl} alt="" className="h-24 w-24 border border-gray-300 object-cover" />
        )}
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">{t("skus")}</span>
          <Button variant="outline" onClick={() => setSkus((rows) => [...rows, { ...EMPTY_SKU }])}>
            {t("addSku")}
          </Button>
        </div>
        {skus.map((sku, index) => (
          <div key={index} className="grid grid-cols-1 gap-3 border border-gray-200 p-3 desktop:grid-cols-2">
            <Input
              name={`sku_code_${index}`}
              label={t("skuCode")}
              value={sku.skuCode}
              onChange={(e) => updateSku(index, { skuCode: e.target.value })}
            />
            <Input
              name={`sku_color_${index}`}
              label={t("color")}
              value={sku.color.zh ?? ""}
              onChange={(e) => updateSku(index, { color: { ...sku.color, zh: e.target.value } })}
            />
            <Input
              name={`sku_moq_${index}`}
              label={t("moq")}
              type="number"
              min={1}
              value={sku.moq}
              onChange={(e) => updateSku(index, { moq: num(e.target.value) ?? 0 })}
            />
            <Input
              name={`sku_price_${index}`}
              label={t("priceCny")}
              type="number"
              min={0}
              step="0.01"
              value={sku.factoryPriceCny}
              onChange={(e) => updateSku(index, { factoryPriceCny: num(e.target.value) ?? 0 })}
            />
            <Input
              name={`sku_width_${index}`}
              label={t("width")}
              type="number"
              value={sku.widthCm ?? ""}
              onChange={(e) => updateSku(index, { widthCm: num(e.target.value) })}
            />
            <Input
              name={`sku_weight_${index}`}
              label={t("weight")}
              type="number"
              value={sku.weightGsm ?? ""}
              onChange={(e) => updateSku(index, { weightGsm: num(e.target.value) })}
            />
            <Input
              name={`sku_lead_${index}`}
              label={t("leadTime")}
              type="number"
              value={sku.leadTimeDays ?? ""}
              onChange={(e) => updateSku(index, { leadTimeDays: num(e.target.value) })}
            />
            <div className="flex items-end">
              <Button
                variant="text"
                disabled={skus.length === 1}
                onClick={() => setSkus((rows) => rows.filter((_, i) => i !== index))}
              >
                {t("removeSku")}
              </Button>
            </div>
          </div>
        ))}
      </div>

      {error && <p className="border-2 border-ink px-3 py-2 text-sm">■ {error}</p>}

      <div className="flex gap-2">
        <Button type="submit" disabled={pending || uploading}>
          {pending ? t("submitting") : t("submit")}
        </Button>
        <Button variant="outline" onClick={() => onDone?.()}>
          {t("cancel")}
        </Button>
      </div>
      <p className="text-xs text-gray-500">{t("reviewHint")}</p>
    </form>
  );
}
