"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { useToast } from "@/components/ui/Toast";
import { SHIPMENT_NODES } from "@/lib/shipments/nodes";
import { addShipmentEvent } from "@/app/[locale]/(cs)/cs/(desk)/shipments/actions";

function localNow(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/** 客服登记一个物流节点。默认填当前时间，因为绝大多数情况是"刚发生"。 */
export function ShipmentEventForm({ orderId }: { orderId: string }) {
  const t = useTranslations("shipment");
  const te = useTranslations("errors");
  const toast = useToast();
  const [pending, startTransition] = useTransition();

  const [node, setNode] = useState<string>(SHIPMENT_NODES[0]);
  const [when, setWhen] = useState(localNow());
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const errText = (c: string) => (te.has(c) ? te(c) : c);

  return (
    <form
      action={() => {
        setError(null);
        startTransition(async () => {
          const result = await addShipmentEvent({ orderId, node, occurredAt: when, note });
          if (!result.ok) {
            setError(errText(result.error));
            return;
          }
          toast(t("added"));
          setNote("");
          setWhen(localNow());
        });
      }}
      className="flex flex-col gap-2 border border-gray-200 p-3"
    >
      <Select
        name={`node-${orderId}`}
        label={t("nodeLabel")}
        value={node}
        onChange={(e) => setNode(e.target.value)}
        options={SHIPMENT_NODES.map((n) => ({ value: n, label: t(`node.${n}`) }))}
      />
      <Input
        name={`when-${orderId}`}
        label={t("occurredAt")}
        type="datetime-local"
        value={when}
        onChange={(e) => setWhen(e.target.value)}
      />
      <Input name={`note-${orderId}`} label={t("note")} value={note} onChange={(e) => setNote(e.target.value)} />
      <Button type="submit" disabled={pending}>
        {pending ? t("adding") : t("add")}
      </Button>
      {error && <p className="text-xs">■ {error}</p>}
    </form>
  );
}
