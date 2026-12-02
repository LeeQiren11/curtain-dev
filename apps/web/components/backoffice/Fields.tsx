import { LOCALES, type Locale } from "@/lib/i18n/config";
import type { I18nText } from "@/lib/i18n/pick";

const LOCALE_LABEL: Record<Locale, string> = { zh: "中文", en: "English", vi: "Tiếng Việt", id: "Bahasa Indonesia" };
const ORDER: Locale[] = ["zh", "en", "vi", "id"];

/** 多语言字段：中文、英文、越南语、印尼语各一个输入框。未填写的语言前台会回退到英文/中文。 */
export function I18nFields({ name, label, value, multiline = false, rows = 3 }: {
  name: string;
  label: string;
  value?: I18nText;
  multiline?: boolean;
  rows?: number;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1 text-sm font-medium">{label}</legend>
      <div className={`grid gap-2 ${multiline ? "" : "tablet:grid-cols-2"}`}>
        {ORDER.filter((l) => (LOCALES as readonly string[]).includes(l)).map((l) => (
          <label key={l} className="flex flex-col gap-1 text-xs text-gray-500">
            {LOCALE_LABEL[l]}
            {multiline ? (
              <textarea name={`${name}.${l}`} defaultValue={value?.[l] ?? ""} rows={rows}
                className="rounded-field border border-gray-300 bg-paper p-2 text-sm text-ink" />
            ) : (
              <input name={`${name}.${l}`} defaultValue={value?.[l] ?? ""}
                className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm text-ink" />
            )}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function TextField({ name, label, value, type = "text", hint, required, step }: {
  name: string; label: string; value?: string | number | null; type?: string; hint?: string; required?: boolean; step?: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-gray-700">{label}</span>
      <input name={name} type={type} step={step} defaultValue={value ?? ""} required={required}
        className="min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm" />
      {hint && <span className="text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

export function ImageField({ name, label, current, clearName, clearLabel }: {
  name: string; label: string; current?: string | null; clearName?: string; clearLabel?: string;
}) {
  return (
    <div className="flex flex-col gap-2 text-sm">
      <span className="text-gray-700">{label}</span>
      {current && (
        // eslint-disable-next-line @next/next/no-img-element -- 后台预览
        <img src={current} alt="" className="h-24 w-40 border border-gray-100 object-cover" />
      )}
      <input type="file" name={name} accept="image/jpeg,image/png,image/webp,image/svg+xml" className="text-sm" />
      {current && clearName && (
        <label className="flex items-center gap-2 text-xs text-gray-700">
          <input type="checkbox" name={clearName} value="1" /> {clearLabel}
        </label>
      )}
    </div>
  );
}

export function CheckField({ name, label, checked }: { name: string; label: string; checked?: boolean }) {
  return (
    <label className="flex min-h-[40px] items-center gap-2 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} /> {label}
    </label>
  );
}
