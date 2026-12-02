import { describe, expect, it } from "vitest";
import { orderTone, dispatchTone } from "@/lib/order/tone";

describe("orderTone（订单状态样式）", () => {
  it("已完成/已送达 → done", () => {
    expect(orderTone("completed")).toBe("done");
    expect(orderTone("delivered")).toBe("done");
  });
  it("已取消 → todo", () => {
    expect(orderTone("cancelled")).toBe("todo");
  });
  it("进行中的状态 → active", () => {
    expect(orderTone("pending_payment")).toBe("active");
    expect(orderTone("payment_review")).toBe("active");
    expect(orderTone("confirmed")).toBe("active");
    expect(orderTone("in_fulfillment")).toBe("active");
    expect(orderTone("shipped")).toBe("active");
  });
});

describe("dispatchTone（备货单状态样式）", () => {
  it("已收货/已拼货 → done", () => {
    expect(dispatchTone("received")).toBe("done");
    expect(dispatchTone("batched")).toBe("done");
  });
  it("质检不合格 → alert", () => {
    expect(dispatchTone("qc_failed")).toBe("alert");
  });
  it("已关闭 → done", () => {
    expect(dispatchTone("closed")).toBe("done");
  });
  it("其余进行中 → active", () => {
    expect(dispatchTone("dispatched")).toBe("active");
    expect(dispatchTone("accepted")).toBe("active");
    expect(dispatchTone("in_production")).toBe("active");
    expect(dispatchTone("shipped_to_warehouse")).toBe("active");
    expect(dispatchTone("ready_for_batch")).toBe("active");
  });
});
