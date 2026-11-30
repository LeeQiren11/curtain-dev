"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";

const roles = ["customer", "finance", "cs", "factory"] as const;
type Role = (typeof roles)[number];

export function RolePreview() {
  const t = useTranslations("rolePreview");
  const workspace = useTranslations("workspace");
  const common = useTranslations("common");
  const [role, setRole] = useState<Role>("customer");
  const [progress, setProgress] = useState<Record<Role,number>>({ customer: 0, finance: 0, cs: 0, factory: 0 });
  const step = progress[role];
  const last = role === "factory" ? 3 : 1;

  function advance() {
    setProgress((previous) => ({ ...previous, [role]: Math.min(last, previous[role] + 1) }));
  }

  return (
    <section className="mx-auto max-w-3xl space-y-5 py-6">
      <Link className="underline" href="/workspace">{common("back")}</Link>
      <h1 className="text-2xl font-medium">{t("title")}</h1>
      <p className="rounded border bg-gray-50 p-3">{t("notice")}</p>
      <nav className="flex flex-wrap gap-2" aria-label={t("title")}>
        {roles.map((item) => (
          <button key={item} type="button" onClick={() => setRole(item)} aria-pressed={role === item}
            className={`min-h-touch rounded border px-3 ${role === item ? "bg-ink text-paper" : "bg-paper"}`}>
            {workspace(`role.${item}`)}
          </button>
        ))}
      </nav>
      <article className="space-y-4 rounded border p-4">
        <h2 className="text-lg font-medium">{t(`${role}Title`)}</h2>
        <p className="text-sm">{t(`${role}Example`)}</p>
        <p role="status">{t(`${role}Status${step}`)}</p>
        <div className="flex flex-wrap gap-3">
          {step < last && <button type="button" onClick={advance} className="min-h-touch rounded bg-ink px-4 text-paper">
            {t(`${role}Action${step}`)}
          </button>}
          {step > 0 && <button type="button" onClick={() => setProgress((previous) => ({ ...previous, [role]: 0 }))}
            className="min-h-touch rounded border px-4">{t("reset")}</button>}
        </div>
      </article>
    </section>
  );
}
