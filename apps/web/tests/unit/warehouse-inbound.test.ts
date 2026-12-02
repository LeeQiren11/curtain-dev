import { describe, expect, it } from "vitest";
import {
  INBOUND_LINE_COLUMNS,
  INBOUND_STATUS,
  INBOUND_SUB_ORDER_COLUMNS,
  resolveInboundDetail,
} from "@/lib/warehouse/inbound";

const cols = (s: string) => s.split(",").map((c) => c.trim());

describe("仓库入库页的查询口径（隐私与价格边界）", () => {
  it("明细只取 sku_code 与 qty，不取订单号与匿名代号", () => {
    expect(cols(INBOUND_LINE_COLUMNS)).toEqual(["sku_code", "qty"]);
  });

  it("不读任何客户资料、订单或价格字段", () => {
    const forbidden = /consignee|name|phone|address|city|postal|order_no|recipient|price|cost|amount|markup|factory_id|\*/i;
    for (const c of [...cols(INBOUND_SUB_ORDER_COLUMNS), ...cols(INBOUND_LINE_COLUMNS)]) {
      expect(c).not.toMatch(forbidden);
    }
  });

  it("待收货状态是「已发往仓库」", () => {
    expect(INBOUND_STATUS).toBe("shipped_to_warehouse");
  });
});

describe("resolveInboundDetail（详情页状态）", () => {
  const ok = { subOrderError: false, subOrderFound: true, linesError: false };

  it("读取备货单出错 → 读取失败", () => {
    expect(resolveInboundDetail({ ...ok, subOrderError: true, lines: null }).kind).toBe("load_failed");
  });

  it("备货单不存在 → 不存在（即使明细为空也不算数据异常）", () => {
    expect(resolveInboundDetail({ ...ok, subOrderFound: false, lines: [] }).kind).toBe("not_found");
  });

  it("读取明细出错 → 读取失败", () => {
    expect(resolveInboundDetail({ ...ok, linesError: true, lines: null }).kind).toBe("load_failed");
  });

  it("备货单存在但没有明细 → 数据异常（不能当成空单）", () => {
    expect(resolveInboundDetail({ ...ok, lines: [] }).kind).toBe("anomaly");
    expect(resolveInboundDetail({ ...ok, lines: null }).kind).toBe("anomaly");
  });

  it("数量无法解析 → 数据异常", () => {
    expect(resolveInboundDetail({ ...ok, lines: [{ sku_code: "A", qty: "abc" }] }).kind).toBe("anomaly");
  });

  it("正常明细：数量转为数字并合计（数据库 numeric 可能以字符串返回）", () => {
    const s = resolveInboundDetail({
      ...ok,
      lines: [
        { sku_code: "BO-280-GR", qty: 50 },
        { sku_code: "BO-280-BE", qty: "12.5" },
      ],
    });
    expect(s).toEqual({
      kind: "ok",
      lines: [
        { sku_code: "BO-280-GR", qty: 50 },
        { sku_code: "BO-280-BE", qty: 12.5 },
      ],
      totalQty: 62.5,
    });
  });

  it("合计避免浮点误差", () => {
    const s = resolveInboundDetail({
      ...ok,
      lines: [
        { sku_code: "A", qty: 0.1 },
        { sku_code: "B", qty: 0.2 },
      ],
    });
    expect(s.kind === "ok" && s.totalQty).toBe(0.3);
  });
});
