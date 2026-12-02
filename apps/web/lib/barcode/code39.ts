/**
 * Code 39 条码（包装标签上的订单号）。纯函数生成条/空宽度序列，由页面渲染为 SVG，不引入第三方库。
 * 每个字符 9 个单元（5 条 4 空，交替，从条开始），其中 3 个为宽单元；字符之间加一个窄空。
 */
const TABLE: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn", "4": "nnnwwnnnw",
  "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw", "8": "wnnwnnwnn", "9": "nnwwnnwnn",
  A: "wnnnnwnnw", B: "nnwnnwnnw", C: "wnwnnwnnn", D: "nnnnwwnnw", E: "wnnnwwnnn",
  F: "nnwnwwnnn", G: "nnnnnwwnw", H: "wnnnnwwnn", I: "nnwnnwwnn", J: "nnnnwwwnn",
  K: "wnnnnnnww", L: "nnwnnnnww", M: "wnwnnnnwn", N: "nnnnwnnww", O: "wnnnwnnwn",
  P: "nnwnwnnwn", Q: "nnnnnnwww", R: "wnnnnnwwn", S: "nnwnnnwwn", T: "nnnnwnwwn",
  U: "wwnnnnnnw", V: "nwwnnnnnw", W: "wwwnnnnnn", X: "nwnnwnnnw", Y: "wwnnwnnnn",
  Z: "nwwnwnnnn", "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "*": "nwnnwnwnn",
};

export type Bar = { x: number; w: number };

/** 返回条的位置与宽度（单位：窄单元），以及总宽度。不支持的字符抛错。 */
export function code39(value: string, wide = 3): { bars: Bar[]; width: number } {
  const text = `*${value.toUpperCase()}*`;
  const bars: Bar[] = [];
  let x = 0;
  for (let c = 0; c < text.length; c++) {
    const pattern = TABLE[text[c] as string];
    if (!pattern) throw new Error(`code39_unsupported_char:${text[c]}`);
    for (let i = 0; i < 9; i++) {
      const w = pattern[i] === "w" ? wide : 1;
      if (i % 2 === 0) bars.push({ x, w });
      x += w;
    }
    if (c < text.length - 1) x += 1; // 字符间隔
  }
  return { bars, width: x };
}

export function isCode39Encodable(value: string): boolean {
  return [...value.toUpperCase()].every((ch) => ch in TABLE && ch !== "*");
}
