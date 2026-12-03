import type { Tone } from "@/components/ui/Badge";

export const BATCH_TONE: Record<string, Tone> = {
  packing: "active", gps_attached: "active", export_customs: "active", in_transit: "active", dest_customs: "active", delivered: "done",
};

/** 批次下一步（8.3）：与 fn_wh_advance_batch 的合法转换一致 */
export const BATCH_NEXT: Record<string, string | undefined> = {
  gps_attached: "export_customs",
  export_customs: "in_transit",
  in_transit: "dest_customs",
  dest_customs: "delivered",
};

/** 当前批次状态下可以手动登记的报关节点（13.6） */
export function customsNodesFor(status: string, done: string[]): string[] {
  if (status === "export_customs") return ["exported", "released"].filter((n) => !done.includes(n) && (n !== "released" || done.includes("exported")));
  if (status === "dest_customs") return done.includes("cleared") ? [] : ["cleared"];
  return [];
}
