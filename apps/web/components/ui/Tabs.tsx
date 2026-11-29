"use client";
import { useState, type ReactNode } from "react";

/** 标签页：选中项用下划线（线）表达 */
export function Tabs({ tabs, initial }: { tabs: { key: string; label: ReactNode; content: ReactNode }[]; initial?: string }) {
  const [active, setActive] = useState(initial ?? tabs[0]?.key);
  return (
    <div>
      <div role="tablist" className="flex gap-6 overflow-x-auto border-b border-gray-100">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={active === t.key}
            onClick={() => setActive(t.key)}
            className={`min-h-touch whitespace-nowrap border-b-2 text-sm ${
              active === t.key ? "border-ink text-ink" : "border-transparent text-gray-700"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="pt-4">
        {tabs.find((t) => t.key === active)?.content}
      </div>
    </div>
  );
}
