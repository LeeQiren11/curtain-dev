import type { ReactNode } from "react";
import type { Tone } from "./Badge";

/** 时间轴（10.4、13.6）：点 + 线。已完成为黑色实线，未完成为灰色虚线。 */
export type TimelineItem = { key: string; title: ReactNode; time?: ReactNode; note?: ReactNode; tone: Tone };
const GLYPH: Record<Tone, string> = { done: "●", active: "◐", todo: "○", alert: "■" };

export function Timeline({ items }: { items: TimelineItem[] }) {
  return (
    <ol className="flex flex-col">
      {items.map((it, i) => {
        const last = i === items.length - 1;
        return (
          <li key={it.key} className="grid grid-cols-[24px_1fr] gap-3">
            <div className="flex flex-col items-center">
              <span aria-hidden className="leading-6 text-ink">{GLYPH[it.tone]}</span>
              {!last && (
                <span
                  aria-hidden
                  className={`w-px flex-1 ${it.tone === "done" ? "bg-ink" : "border-l border-dashed border-gray-300"}`}
                />
              )}
            </div>
            <div className="pb-6">
              <div className="text-sm font-medium text-ink">{it.title}</div>
              {it.time && <div className="text-xs text-gray-700 tabular-nums">{it.time}</div>}
              {it.note && <div className="mt-1 text-xs text-gray-700">{it.note}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
