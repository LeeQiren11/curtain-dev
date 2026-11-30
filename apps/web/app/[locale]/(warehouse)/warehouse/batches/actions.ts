"use server";

import { z } from "zod";
import { currentSitesAccount } from "@/lib/sites-backend/identity";
import { isLocale } from "@/lib/i18n/config";
import { redirect } from "@/lib/i18n/navigation";
import {
  addShipmentDispatch, advanceShipmentBatch, attachShipmentGps, createShipmentBatch,
  CUSTOMS_NODES, recordShipmentCustoms, SHIPMENT_MODES,
} from "@/lib/sites-backend/shipment-operations";

const text = z.string().trim().min(1).max(128);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const actionSchema = z.discriminatedUnion("operation", [
  z.object({ operation: z.literal("create"), number: text, mode: z.enum(SHIPMENT_MODES), country: z.string().regex(/^[A-Z]{2}$/) }),
  z.object({ operation: z.literal("add"), id, dispatch: z.string().regex(/^[0-9a-f]{32}$/), label: text }),
  z.object({ operation: z.literal("gps"), id, label: text, tag: text }),
  z.object({ operation: z.literal("advance"), id, current: z.enum(["packing","gps_attached","export_customs","in_transit","dest_customs"]) }),
  z.object({ operation: z.literal("customs"), id, node: z.enum(CUSTOMS_NODES) }),
]);

export async function saveShipment(locale: string, data: FormData): Promise<void> {
  if (!isLocale(locale)) return;
  const sites = await currentSitesAccount();
  if (sites.status === "anonymous") return redirect({ href: "/login", locale });
  if (sites.status !== "signed-in" || !["warehouse", "admin"].includes(sites.account.role)) {
    return redirect({ href: "/403", locale });
  }
  const root = "/warehouse/batches";
  const result = actionSchema.safeParse(Object.fromEntries(data));
  const batchId = id.safeParse(data.get("id"));
  const path = batchId.success ? `${root}/${batchId.data}` : root;
  if (!result.success) return redirect({ href: `${path}?result=invalid`, locale });

  const { db, account: { userId } } = sites;
  const input = result.data;
  let saved: object | null = null;
  let destination = path;
  try {
    switch (input.operation) {
      case "create": {
        const created = await createShipmentBatch(db, userId, input);
        saved = created;
        if (created) destination = `${root}/${created.id}`;
        break;
      }
      case "add": saved = await addShipmentDispatch(db, userId, input.id, input.dispatch, input.label); break;
      case "gps": saved = await attachShipmentGps(db, userId, input.id, input.label, input.tag); break;
      case "advance": saved = await advanceShipmentBatch(db, userId, input.id, input.current); break;
      case "customs": saved = await recordShipmentCustoms(db, userId, input.id, input.node); break;
    }
  } catch {
    return redirect({ href: `${path}?result=invalid`, locale });
  }
  return redirect({ href: `${destination}?result=${saved ? "saved" : "invalid"}`, locale });
}
