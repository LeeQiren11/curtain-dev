import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import zh from "@/messages/zh.json";
import vi from "@/messages/vi.json";
import id from "@/messages/id.json";

type Tree = { [k: string]: string | Tree };
const flat = (o: Tree, p = ""): Record<string, string> =>
  Object.entries(o).reduce<Record<string, string>>((acc, [k, v]) => {
    if (typeof v === "string") acc[p + k] = v;
    else Object.assign(acc, flat(v, `${p}${k}.`));
    return acc;
  }, {});

describe("界面文案（7.3、1.3、8.4）", () => {
  const all = { en, zh, vi, id } as Record<string, Tree>;
  it("四种语言键一致", () => {
    const keys = Object.keys(flat(all.en!)).sort();
    for (const l of ["zh", "vi", "id"]) expect(Object.keys(flat(all[l]!)).sort()).toEqual(keys);
  });
  it("财务确认前的状态文案不得出现“已到账”或等价表述", () => {
    // “到账”的各语言表述：已到账 / payment confirmed / đã nhận tiền / pembayaran dikonfirmasi / received
    const banned = /已到账|到账|received|payment confirmed|nhận tiền|pembayaran dikonfirmasi|diterima/i;
    for (const l of Object.keys(all)) {
      const f = flat(all[l]!);
      for (const k of ["payment.state.pending", "payment.state.submitted", "payment.state.partial", "order.state.unpaid", "order.state.first_review", "order.state.balance_review"]) {
        expect(f[k], `${l}:${k}`).not.toMatch(banned);
      }
    }
  });
});
