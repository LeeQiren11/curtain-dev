"use client";

export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" onClick={() => window.print()} className="min-h-touch bg-ink px-4 text-sm text-paper">
      {label}
    </button>
  );
}
