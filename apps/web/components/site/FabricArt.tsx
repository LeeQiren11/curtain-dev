/**
 * 面料垂褶图形：后台还没上传实拍图时的占位视觉（纯 SVG，无外链图片）。
 * tone 对应常见的酒店面料色系；管理员上传图片后由真实照片替代。
 */
export type FabricTone = "charcoal" | "champagne" | "ivory" | "sage" | "navy" | "taupe";

const PALETTES: Record<FabricTone, { base: string; light: string; dark: string; bg: string }> = {
  charcoal: { base: "#3a3733", light: "#5b5650", dark: "#1f1d1a", bg: "#2a2825" },
  champagne: { base: "#c9ad84", light: "#e6d3b3", dark: "#9c7f56", bg: "#b8986b" },
  ivory: { base: "#ece4d6", light: "#faf6ee", dark: "#cfc3ae", bg: "#e2d8c6" },
  sage: { base: "#9aa08c", light: "#bfc4b1", dark: "#727a66", bg: "#8a907c" },
  navy: { base: "#2f3a4c", light: "#4a5870", dark: "#1b2230", bg: "#26303f" },
  taupe: { base: "#8f8172", light: "#b2a594", dark: "#6a5e51", bg: "#7d7062" },
};

export function isFabricTone(v: unknown): v is FabricTone {
  return typeof v === "string" && v in PALETTES;
}

export function FabricArt({ tone = "ivory", folds = 14, className, id }: {
  tone?: FabricTone;
  folds?: number;
  className?: string;
  /** 同页多次出现时传不同 id，避免 SVG 渐变 id 冲突 */
  id: string;
}) {
  const p = PALETTES[tone];
  const w = 1200;
  const h = 800;
  const step = w / folds;
  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      preserveAspectRatio="xMidYMid slice"
      className={className}
      aria-hidden
      focusable="false"
    >
      <defs>
        <linearGradient id={`${id}-fold`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor={p.dark} />
          <stop offset="0.28" stopColor={p.base} />
          <stop offset="0.5" stopColor={p.light} />
          <stop offset="0.72" stopColor={p.base} />
          <stop offset="1" stopColor={p.dark} />
        </linearGradient>
        <linearGradient id={`${id}-sheen`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.16" />
          <stop offset="0.45" stopColor="#ffffff" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.22" />
        </linearGradient>
        <pattern id={`${id}-weave`} width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M0 3h6M3 0v6" stroke="#000" strokeOpacity="0.035" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={w} height={h} fill={p.bg} />
      {Array.from({ length: folds + 1 }, (_, i) => {
        // 每道褶的宽度略有变化，下摆轻微外扩，模拟自然垂坠
        const x = i * step - step / 2;
        const sway = (i % 3) * 6 - 6;
        const top = step * (0.92 + ((i * 37) % 10) / 60);
        const bottom = top * 1.12;
        return (
          <path
            key={i}
            d={`M${x} 0 L${x + top} 0 C${x + top + sway} ${h * 0.4}, ${x + bottom - sway} ${h * 0.7}, ${x + bottom + 8} ${h} L${x - 8} ${h} C${x + sway} ${h * 0.7}, ${x - sway} ${h * 0.4}, ${x} 0 Z`}
            fill={`url(#${id}-fold)`}
          />
        );
      })}
      <rect width={w} height={h} fill={`url(#${id}-weave)`} />
      <rect width={w} height={h} fill={`url(#${id}-sheen)`} />
    </svg>
  );
}
