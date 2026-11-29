import type { ReactNode } from "react";

/** 横向进度条（订单进度）：点 + 线；current 之前为完成，current 为进行中。 */
export function Stepper({ steps, current }: { steps: { key: string; label: ReactNode }[]; current: number }) {
  return (
    <ol className="flex w-full flex-wrap items-start gap-y-4">
      {steps.map((s, i) => {
        const glyph = i < current ? "●" : i === current ? "◐" : "○";
        return (
          <li key={s.key} className="flex min-w-[96px] flex-1 flex-col gap-2">
            <div className="flex items-center">
              <span aria-hidden className="text-ink">{glyph}</span>
              {i < steps.length - 1 && (
                <span aria-hidden className={`mx-1 h-px flex-1 ${i < current ? "bg-ink" : "border-t border-dashed border-gray-300"}`} />
              )}
            </div>
            <span className={`text-xs ${i <= current ? "text-ink" : "text-gray-700"}`}>{s.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
