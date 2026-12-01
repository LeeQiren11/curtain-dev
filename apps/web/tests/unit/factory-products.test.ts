import { describe, expect, it } from "vitest";
import { buildProductArgs, productTone, type ProductInput, type SkuInput } from "@/lib/factory/products";

const SKU: SkuInput = {
  skuCode: "BO-280-GR",
  color: { zh: "灰" },
  widthCm: 280,
  weightGsm: 300,
  moq: 50,
  unit: "meter",
  leadTimeDays: 15,
  images: [],
  factoryPriceCny: 12.5,
};

function base(overrides: Partial<ProductInput> = {}): ProductInput {
  return {
    category: "curtain",
    name: { zh: "遮光布" },
    description: { zh: "遮光" },
    coverUrl: null,
    skus: [{ ...SKU }],
    ...overrides,
  };
}

describe("buildProductArgs", () => {
  it("正常输入整理成 RPC 参数", () => {
    const result = buildProductArgs(base());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.args.p_category).toBe("curtain");
    expect(result.args.p_name).toEqual({ zh: "遮光布" });
    expect(result.args.p_product_id).toBeNull();
    expect(result.args.p_cover_url).toBeNull();
    expect(result.args.p_skus).toHaveLength(1);
    expect(result.args.p_skus[0]).toMatchObject({ sku_code: "BO-280-GR", moq: 50, factory_price_cny: 12.5 });
  });

  it("空语言被剔除，避免公开页显示空白而不是回退英文", () => {
    const result = buildProductArgs(base({ name: { zh: "遮光布", en: "  ", vi: "Vải" } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.args.p_name).toEqual({ zh: "遮光布", vi: "Vải" });
  });

  it("unit 缺省为 meter，空图片被过滤", () => {
    const result = buildProductArgs(
      base({ skus: [{ ...SKU, skuCode: "A", color: {}, widthCm: null, weightGsm: null, moq: 1, unit: "  ", leadTimeDays: null, images: ["", "  "], factoryPriceCny: 1 }] }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.args.p_skus[0]).toMatchObject({ unit: "meter", images: [], width_cm: null });
  });

  it("编辑时透传 product_id 与 sku id", () => {
    const result = buildProductArgs(
      base({
        productId: "11111111-1111-1111-1111-111111111111",
        skus: [{ ...SKU, id: "22222222-2222-2222-2222-222222222222" }],
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.args.p_product_id).toBe("11111111-1111-1111-1111-111111111111");
    expect((result.args.p_skus[0] as Record<string, unknown>).id).toBe("22222222-2222-2222-2222-222222222222");
  });

  it("校验错误码与数据库一致", () => {
    expect(buildProductArgs(base({ category: " " }))).toEqual({ ok: false, error: "category_required" });
    expect(buildProductArgs(base({ name: { en: "x" } }))).toEqual({ ok: false, error: "name_zh_required" });
    expect(buildProductArgs(base({ skus: [] }))).toEqual({ ok: false, error: "sku_required" });
    expect(buildProductArgs(base({ skus: [{ ...SKU, skuCode: " " }] }))).toEqual({ ok: false, error: "sku_code_required" });
    expect(buildProductArgs(base({ skus: [{ ...SKU, moq: 0 }] }))).toEqual({ ok: false, error: "moq_invalid" });
    expect(buildProductArgs(base({ skus: [{ ...SKU, factoryPriceCny: -1 }] }))).toEqual({
      ok: false,
      error: "factory_price_invalid",
    });
  });
});

describe("productTone", () => {
  it("状态映射到点状态（不靠颜色）", () => {
    expect(productTone("published")).toBe("done");
    expect(productTone("pending_review")).toBe("active");
    expect(productTone("hidden")).toBe("alert");
    expect(productTone("draft")).toBe("todo");
    expect(productTone("whatever")).toBe("todo");
  });
});
