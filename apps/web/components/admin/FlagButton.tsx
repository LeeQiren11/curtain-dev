"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { setFlag, type FlagKind } from "@/app/[locale]/(admin)/admin/(staff)/(manage)/actions";

/**
 * 后台的单个开关按钮（厂家公开 / 用户启用 / 国家启用）。
 * 用同一个 server action 处理三种目标，避免三份几乎相同的代码。
 */
export function FlagButton({
  kind,
  id,
  value,
  onLabel,
  offLabel,
}: {
  kind: FlagKind;
  id: string;
  value: boolean;
  onLabel: string;
  offLabel: string;
}) {
  const t = useTranslations("admin");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const toggle = () => {
    setError(null);
    startTransition(async () => {
      const result = await setFlag({ kind, id, value: !value });
      if (!result.ok) {
        setError(te.has(result.error) ? te(result.error) : result.error);
        return;
      }
      toast(t("saved"));
    });
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="outline" disabled={pending} onClick={toggle}>
        {value ? offLabel : onLabel}
      </Button>
      {error && <span className="text-xs">■ {error}</span>}
    </div>
  );
}
