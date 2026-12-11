import type { ReactNode } from "react";
import { cx } from "@/utils/classNames";

export type CheckboxProps = {
  isChecked: boolean;
  onChange?: (isChecked: boolean) => void;
  isReadOnly?: boolean;
  label?: string;
  children?: ReactNode;
};

const BOX_CLASSES =
  "peer m-0 size-5 appearance-none rounded-lg border-[1.5px] border-dim/70 bg-transparent checked:border-accent checked:bg-accent focus-visible:outline-offset-[3px] disabled:opacity-40";

export function Checkbox({
  isChecked,
  onChange,
  isReadOnly = false,
  label,
  children,
}: CheckboxProps) {
  const hasVisibleLabel = children !== undefined;

  function handleChange(isNextChecked: boolean) {
    if (!isReadOnly) onChange?.(isNextChecked);
  }

  const box = (
    <span className="relative inline-flex size-5 shrink-0">
      <input
        type="checkbox"
        checked={isChecked}
        aria-label={label}
        aria-readonly={isReadOnly}
        tabIndex={isReadOnly ? -1 : undefined}
        onChange={(event) => handleChange(event.target.checked)}
        className={cx(BOX_CLASSES, !isReadOnly && "cursor-pointer hover:shadow-ring")}
      />
      <svg
        className="pointer-events-none absolute inset-0 m-auto size-3 text-accent-ink opacity-0 peer-checked:opacity-100"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2.6 6.5l2.2 2.2 4.6-5.1" />
      </svg>
    </span>
  );

  if (!hasVisibleLabel) {
    return box;
  }

  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      {box}
      {children}
    </label>
  );
}
