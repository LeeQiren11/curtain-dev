import { code39, isCode39Encodable } from "@/lib/barcode/code39";

/** 订单号条码（SVG，打印清晰） */
export function Barcode({ value, height = 64, className }: { value: string; height?: number; className?: string }) {
  if (!isCode39Encodable(value)) return null;
  const { bars, width } = code39(value);
  const quiet = 10;
  return (
    <svg viewBox={`0 0 ${width + quiet * 2} ${height}`} className={className} role="img" aria-label={value} preserveAspectRatio="none">
      <rect width={width + quiet * 2} height={height} fill="#fff" />
      {bars.map((b, i) => <rect key={i} x={b.x + quiet} y={0} width={b.w} height={height} fill="#000" />)}
    </svg>
  );
}
