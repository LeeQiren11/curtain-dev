"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useToast } from "@/components/ui/Toast";
import { acceptDispatch, shipDispatch, startProduction } from "@/app/[locale]/(factory)/factory/dispatches/actions";

/**
 * 工厂对备货单的动作（T12）。按钮只按当前状态显示下一步，
 * 但真正的前置校验在数据库函数里——即使有人伪造请求，跳过节点也会被拒绝。
 */
export function DispatchActions({ subOrderId, status }: { subOrderId: string; status: string }) {
  const t = useTranslations("dispatch");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const [shipping, setShipping] = useState(false);
  const [carrier, setCarrier] = useState("");
  const [trackingNo, setTrackingNo] = useState("");
  const [eta, setEta] = useState("");
  const [error, setError] = useState<string | null>(null);

  const errText = (c: string) => (te.has(c) ? te(c) : c);

  const run = (fn: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok) {
        setError(errText(result.error));
        return;
      }
      toast(t("done"));
      setShipping(false);
    });
  };

  if (status === "dispatched") {
    return (
      <div className="flex flex-col gap-1">
        <Button disabled={pending} onClick={() => run(() => acceptDispatch(subOrderId))}>
          {t("accept")}
        </Button>
        {error && <span className="text-xs">■ {error}</span>}
      </div>
    );
  }

  if (status === "accepted") {
    return (
      <div className="flex flex-col gap-1">
        <Button disabled={pending} onClick={() => run(() => startProduction(subOrderId))}>
          {t("start")}
        </Button>
        {error && <span className="text-xs">■ {error}</span>}
      </div>
    );
  }

  if (status === "in_production") {
    return (
      <div className="flex flex-col gap-2">
        <Button variant="outline" disabled={pending} onClick={() => setShipping((v) => !v)}>
          {t("ship")}
        </Button>
        {shipping && (
          <div className="flex flex-col gap-2 border border-gray-200 p-3">
            <Input name="carrier" label={t("carrier")} value={carrier} onChange={(e) => setCarrier(e.target.value)} />
            <Input
              name="trackingNo"
              label={t("trackingNo")}
              value={trackingNo}
              onChange={(e) => setTrackingNo(e.target.value)}
            />
            <Input
              name="eta"
              label={t("expectedArrival")}
              type="date"
              value={eta}
              onChange={(e) => setEta(e.target.value)}
            />
            <Button
              disabled={pending}
              onClick={() =>
                run(() =>
                  shipDispatch({ subOrderId, carrier, trackingNo, expectedArrival: eta }),
                )
              }
            >
              {t("shipConfirm")}
            </Button>
          </div>
        )}
        {error && <span className="text-xs">■ {error}</span>}
      </div>
    );
  }

  return null;
}
