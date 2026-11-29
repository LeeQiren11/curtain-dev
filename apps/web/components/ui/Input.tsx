import { forwardRef, type InputHTMLAttributes } from "react";
import { cx } from "./cx";

type Props = InputHTMLAttributes<HTMLInputElement> & { label?: string; error?: string };

/** 输入框：允许 2px 圆角（10.2）。label / error 文案由调用方传入 i18n 结果。 */
export const Input = forwardRef<HTMLInputElement, Props>(function Input({ label, error, className, id, ...props }, ref) {
  const inputId = id ?? props.name;
  return (
    <label htmlFor={inputId} className="flex flex-col gap-1 text-sm">
      {label && <span className="text-gray-700">{label}</span>}
      <input
        ref={ref}
        id={inputId}
        aria-invalid={Boolean(error)}
        className={cx(
          "min-h-touch rounded-field border bg-paper px-3 text-base text-ink placeholder:text-gray-500",
          error ? "border-2 border-ink" : "border-gray-300 focus:border-ink",
          "outline-none",
          className,
        )}
        {...props}
      />
      {error && <span className="text-xs text-ink">■ {error}</span>}
    </label>
  );
});
