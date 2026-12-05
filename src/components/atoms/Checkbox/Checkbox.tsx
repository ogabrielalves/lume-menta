import type { ReactNode } from "react";

export type CheckboxProps = {
  isChecked: boolean;
  onChange?: (isChecked: boolean) => void;
  isReadOnly?: boolean;
  label?: string;
  children?: ReactNode;
};

const BOX_CLASSES = "size-5 shrink-0 accent-accent";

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
    <input
      type="checkbox"
      checked={isChecked}
      aria-label={label}
      aria-readonly={isReadOnly}
      tabIndex={isReadOnly ? -1 : undefined}
      onChange={(event) => handleChange(event.target.checked)}
      className={BOX_CLASSES}
    />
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
