/**
 * 翻译前保护（12.4）：价格、数量、订单号、付款备注码、银行账号不得被翻译或改写。
 * 做法：一次扫描，把它们替换成占位符 ⟦n⟧，翻译后还原；
 * 任何占位符丢失或重复 → 判定失败，调用方回退原文。
 */
const PROTECTED = new RegExp(
  [
    String.raw`\b(?:SO|FO|PAY|QT)[-A-Z0-9]*\d[-A-Z0-9]*`, // 订单号、备货单号、付款备注码、报价单号
    String.raw`(?:[$₫]|Rp|USD|VND|IDR|CNY)\s?\d[\d.,]*`, // 带币种的金额
    String.raw`\d[\d.,]*`, // 其余数字（数量、账号、规格）
  ].join("|"),
  "g",
);

export function protect(text: string): { masked: string; tokens: string[] } {
  const tokens: string[] = [];
  const masked = text.replace(PROTECTED, (m) => {
    tokens.push(m);
    return `⟦${tokens.length - 1}⟧`;
  });
  return { masked, tokens };
}

export function restore(translated: string, tokens: string[]): string | null {
  for (let i = 0; i < tokens.length; i++) {
    if (translated.split(`⟦${i}⟧`).length - 1 !== 1) return null;
  }
  if ((translated.match(/⟦\d+⟧/g) ?? []).length !== tokens.length) return null;
  return translated.replace(/⟦(\d+)⟧/g, (_, n: string) => tokens[Number(n)] ?? "");
}
