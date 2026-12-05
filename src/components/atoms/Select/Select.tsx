import type { ReactNode } from "react";
import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";

export type SelectProps = {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
  variant?: "default" | "surface";
  isMono?: boolean;
};

export function Select({
  id,
  label,
  value,
  onChange,
  children,
  variant = "default",
  isMono = false,
}: SelectProps) {
  return (
    <div className="relative flex items-center">
      <select
        id={id}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cx(
          "h-[38px] w-full min-w-32 appearance-none rounded-[7px] border border-line-strong py-0 pr-9 pl-3 text-[13px] text-fg hover:border-line-hover",
          variant === "surface" ? "bg-card" : "bg-field",
          isMono && "font-mono",
        )}
      >
        {children}
      </select>
      <span className="pointer-events-none absolute right-3 text-muted">
        <Icon name="chevronDown" strokeWidth={2} />
      </span>
    </div>
  );
}
