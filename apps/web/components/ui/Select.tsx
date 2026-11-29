import { forwardRef, type SelectHTMLAttributes } from "react";
import { cx } from "./cx";

type Props = SelectHTMLAttributes<HTMLSelectElement> & {
  label?: string;
  options: { value: string; label: string }[];
};

export const Select = forwardRef<HTMLSelectElement, Props>(function Select(
  { label, options, className, id, ...props },
  ref,
) {
  const selectId = id ?? props.name;
  return (
    <label htmlFor={selectId} className="flex flex-col gap-1 text-sm">
      {label && <span className="text-gray-700">{label}</span>}
      <select
        ref={ref}
        id={selectId}
        className={cx("min-h-touch rounded-field border border-gray-300 bg-paper px-3 text-base focus:border-ink", className)}
        {...props}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
});
