import type { ReactNode } from "react";

export function EmptyState({ title, action }: { title: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 bg-dots bg-dotgrid px-6 py-16 text-center">
      <span aria-hidden className="text-gray-300">○</span>
      <p className="text-sm text-gray-700">{title}</p>
      {action}
    </div>
  );
}
