"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** 模态框：使用原生 <dialog>，自带焦点管理与 Esc 关闭，无额外依赖。 */
export function Modal({ open, onClose, title, children, closeLabel }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  children: ReactNode;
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
      className="w-[min(560px,calc(100vw-32px))] border border-ink bg-paper p-0 text-ink backdrop:bg-ink/40"
    >
      <div className="flex items-center justify-between border-b border-gray-100 px-4">
        <h2 className="py-3 text-lg font-medium">{title}</h2>
        <button onClick={onClose} aria-label={closeLabel} className="min-h-touch min-w-touch text-lg">
          ×
        </button>
      </div>
      <div className="p-4">{children}</div>
    </dialog>
  );
}
