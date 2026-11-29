"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** 抽屉：平板以下侧栏收起为抽屉（10.6）。同样基于原生 <dialog>。 */
export function Drawer({ open, onClose, children, side = "left", closeLabel }: {
  open: boolean;
  onClose: () => void;
  children: ReactNode;
  side?: "left" | "right";
  closeLabel: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      className={`m-0 h-full max-h-none w-[min(320px,85vw)] bg-paper p-0 text-ink backdrop:bg-ink/40 ${
        side === "left" ? "mr-auto border-r" : "ml-auto border-l"
      } border-ink`}
    >
      <div className="flex justify-end">
        <button onClick={onClose} aria-label={closeLabel} className="min-h-touch min-w-touch text-lg">
          ×
        </button>
      </div>
      <div className="px-4 pb-6">{children}</div>
    </dialog>
  );
}
