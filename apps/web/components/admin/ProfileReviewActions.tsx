"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { reviewProfile } from "@/app/[locale]/(admin)/admin/(staff)/(manage)/products/actions";

/**
 * 运营审核厂家资料。驳回必须填原因——数据库要求 reject_reason_required，
 * 且驳回会写审计日志，便于日后追查。
 */
export function ProfileReviewActions({ factoryId }: { factoryId: string }) {
  const t = useTranslations("review");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  const run = (approve: boolean) => {
    setError(null);
    if (!approve && !reason.trim()) {
      setError(t("reasonRequired"));
      return;
    }
    startTransition(async () => {
      const result = await reviewProfile({ factoryId, approve, reason });
      if (!result.ok) {
        setError(te.has(result.error) ? te(result.error) : result.error);
        return;
      }
      toast(approve ? t("profileApproved") : t("profileRejected"));
      setRejecting(false);
      setReason("");
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button disabled={pending} onClick={() => run(true)}>
          {t("approve")}
        </Button>
        <Button variant="outline" disabled={pending} onClick={() => setRejecting((v) => !v)}>
          {t("reject")}
        </Button>
      </div>

      {rejecting && (
        <div className="flex flex-wrap items-end gap-2">
          <Input
            name={`reason-${factoryId}`}
            label={t("rejectReason")}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button variant="outline" disabled={pending} onClick={() => run(false)}>
            {t("rejectConfirm")}
          </Button>
        </div>
      )}

      {error && <span className="text-xs">■ {error}</span>}
    </div>
  );
}
