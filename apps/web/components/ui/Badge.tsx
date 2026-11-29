import type { ReactNode } from "react";
import { cx } from "./cx";

/**
 * 点状态（10.4）：状态不靠颜色，靠形状 + 文字。
 * done ● / active ◐ / todo ○ / alert ■（加粗边框，须附原因）
 */
export type Tone = "done" | "active" | "todo" | "alert";
const GLYPH: Record<Tone, string> = { done: "●", active: "◐", todo: "○", alert: "■" };

export function Badge({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1.5 rounded-field px-2 py-0.5 text-xs text-ink",
        tone === "alert" ? "border-2 border-ink font-medium" : "border border-gray-300",
        className,
      )}
    >
      <span aria-hidden>{GLYPH[tone]}</span>
      {children}
    </span>
  );
}
