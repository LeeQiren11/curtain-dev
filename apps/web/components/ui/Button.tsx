import type { ButtonHTMLAttributes } from "react";
import { cx } from "./cx";

/** 按钮：实心 / 描边 / 文字（10.5）。最小触控 44×44（10.6）。 */
type Variant = "solid" | "outline" | "text";
const styles: Record<Variant, string> = {
  solid: "bg-ink text-paper border border-ink hover:bg-gray-700",
  outline: "bg-paper text-ink border border-ink hover:bg-gray-50",
  text: "bg-transparent text-ink underline-offset-4 hover:underline",
};

export function Button({
  variant = "solid",
  className,
  type = "button",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      type={type}
      className={cx(
        "inline-flex min-h-touch min-w-touch items-center justify-center gap-2 px-4 text-sm font-medium",
        "disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}
