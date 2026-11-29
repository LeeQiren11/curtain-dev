"use client";
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type ToastItem = { id: number; text: string; tone: "info" | "alert" };
const Ctx = createContext<(text: string, tone?: ToastItem["tone"]) => void>(() => {});

/** 轻提示：底部居中，4 秒消失。text 必须是已翻译的文案。 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const push = useCallback((text: string, tone: ToastItem["tone"] = "info") => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, text, tone }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4000);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4">
        {items.map((t) => (
          <div key={t.id} className={`bg-ink px-4 py-3 text-sm text-paper ${t.tone === "alert" ? "border-2 border-paper" : ""}`}>
            {t.tone === "alert" ? "■ " : "● "}
            {t.text}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export const useToast = () => useContext(Ctx);
