import type { ReactNode } from "react";

/** 运营页共用的小组件：区块、字段、表格外框。保持与后台其他页面一致的线条风格。 */
export function Section({ title, children, aside }: { title: ReactNode; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-ink pb-2">
        <h2 className="text-lg font-medium">{title}</h2>
        {aside && <div className="text-sm text-gray-700">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-gray-700">{label}</span>
      {children}
    </label>
  );
}

export const inputCls = "min-h-[40px] rounded-field border border-gray-300 bg-paper px-2 text-sm";

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto border border-gray-200 bg-paper">{children}</div>;
}

export function Stat({ label, value, hint }: { label: ReactNode; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1 border border-gray-100 bg-paper p-4">
      <span className="text-xs text-gray-500">{label}</span>
      <span className="font-display text-2xl tabular-nums">{value}</span>
      {hint && <span className="text-xs text-gray-500">{hint}</span>}
    </div>
  );
}
