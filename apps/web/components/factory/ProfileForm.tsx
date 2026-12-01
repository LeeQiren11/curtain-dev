"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { publicEnv } from "@/lib/env.public";
import { CONTENT_LOCALES } from "@/lib/factory/products";
import { submitProfile } from "@/app/[locale]/(factory)/factory/profile/actions";

type Draft = {
  name: Record<string, string>;
  intro: Record<string, string>;
  capacity: Record<string, string>;
  certifications: string[];
  coverUrl: string;
};

/**
 * 厂家资料（T07A）。提交后进入 pending_review，运营审核通过才更新公开资料页。
 * 资料分四种语言；中文必填，其余缺失时公开页回退英文（手册 7.3）。
 */
export function ProfileForm({ initial }: { initial: Draft }) {
  const t = useTranslations("factory");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const [name, setName] = useState(initial.name);
  const [intro, setIntro] = useState(initial.intro);
  const [capacity, setCapacity] = useState(initial.capacity);
  const [certs, setCerts] = useState(initial.certifications.join(", "));
  const [coverUrl, setCoverUrl] = useState(initial.coverUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errorText = (code: string) => (te.has(code) ? te(code) : te("unknown_error"));

  async function handleUpload(file: File) {
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("purpose", "factoryImages");
      const res = await fetch("/api/upload", { method: "POST", body });
      if (!res.ok) {
        setError(errorText("upload_type_not_allowed"));
        return;
      }
      const json = (await res.json()) as { bucket: string; path: string };
      setCoverUrl(`${publicEnv.supabaseUrl}/storage/v1/object/public/${json.bucket}/${json.path}`);
    } finally {
      setUploading(false);
    }
  }

  function onSubmit() {
    setError(null);
    startTransition(async () => {
      const result = await submitProfile({
        name,
        intro,
        capacity,
        certifications: certs.split(",").map((c) => c.trim()).filter(Boolean),
        coverUrl: coverUrl || null,
      });
      if (!result.ok) {
        setError(errorText(result.error));
        return;
      }
      toast(t("profileSubmitted"));
    });
  }

  return (
    <form action={onSubmit} className="flex max-w-2xl flex-col gap-5">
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
        <legend className="text-sm text-gray-700">{t("intro")}</legend>
        {CONTENT_LOCALES.map((locale) => (
          <label key={`intro-${locale}`} className="flex flex-col gap-1 text-sm">
            <span className="text-gray-700">{t(`lang.${locale}`)}</span>
            <textarea
              name={`intro_${locale}`}
              rows={3}
              value={intro[locale] ?? ""}
              onChange={(e) => setIntro((prev) => ({ ...prev, [locale]: e.target.value }))}
              className="rounded-field border border-gray-300 bg-paper px-3 py-2 text-base text-ink focus:border-ink focus:outline-none"
            />
          </label>
        ))}
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm text-gray-700">{t("capacity")}</legend>
        {CONTENT_LOCALES.map((locale) => (
          <Input
            key={`cap-${locale}`}
            name={`capacity_${locale}`}
            label={t(`lang.${locale}`)}
            value={capacity[locale] ?? ""}
            onChange={(e) => setCapacity((prev) => ({ ...prev, [locale]: e.target.value }))}
          />
        ))}
      </fieldset>

      <Input
        name="certifications"
        label={t("certifications")}
        value={certs}
        onChange={(e) => setCerts(e.target.value)}
        placeholder={t("certificationsHint")}
      />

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
          <img src={coverUrl} alt="" className="h-24 w-32 border border-gray-300 object-cover" />
        )}
      </div>

      {error && <p className="border-2 border-ink px-3 py-2 text-sm">■ {error}</p>}

      <div>
        <Button type="submit" disabled={pending || uploading}>
          {pending ? t("submitting") : t("submit")}
        </Button>
      </div>
      <p className="text-xs text-gray-500">{t("reviewHint")}</p>
    </form>
  );
}
