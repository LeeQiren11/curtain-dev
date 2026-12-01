import { describe, expect, it } from "vitest";
import { SHIPMENT_NODES, nodeProgress } from "@/lib/shipments/nodes";

describe("SHIPMENT_NODES", () => {
  it("节点顺序与业务顺序一致（改这里要同步 0012 的 check 约束）", () => {
    expect([...SHIPMENT_NODES]).toEqual([
      "preparing",
      "packing",
      "dispatched_cn",
      "export_customs",
      "loading",
      "departed",
      "in_transit",
      "arrived",
      "dest_customs",
      "out_for_delivery",
      "delivered",
    ]);
  });
});

describe("nodeProgress", () => {
  it("首尾分别为最小与满进度", () => {
    expect(nodeProgress("preparing")).toBe(9);
    expect(nodeProgress("delivered")).toBe(100);
  });

  it("进度随节点单调递增", () => {
    const values = SHIPMENT_NODES.map(nodeProgress);
    for (let i = 1; i < values.length; i += 1) {
      const current = values[i] ?? 0;
      const previous = values[i - 1] ?? 0;
      expect(current).toBeGreaterThan(previous);
    }
  });

  it("未知节点返回 0，不抛异常（数据库里可能先于前端加节点）", () => {
    expect(nodeProgress("something_new")).toBe(0);
    expect(nodeProgress("")).toBe(0);
  });
});
