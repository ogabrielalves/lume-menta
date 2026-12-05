import type { ReactNode } from "react";
import { cx } from "@/utils/classNames";

export type BadgeVariant = "accent" | "warn" | "sky" | "danger" | "neutral";
export type BadgeSize = "sm" | "md";

export type BadgeProps = {
  children: ReactNode;
  variant?: BadgeVariant;
  size?: BadgeSize;
  isUppercase?: boolean;
};

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  accent: "rounded bg-accent-soft text-accent-strong",
  warn: "rounded bg-warn-soft text-warn",
  sky: "rounded bg-sky-soft text-sky",
  danger: "rounded bg-danger-soft text-danger",
  neutral: "rounded border border-line-strong bg-field font-medium text-fg-soft",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: "px-2 py-0.5 text-2xs",
  md: "px-2.5 py-1 text-xs",
};

export function Badge({
  children,
  variant = "accent",
  size = "sm",
  isUppercase = false,
}: BadgeProps) {
  return (
    <span
      className={cx(
        "inline-flex items-center gap-1 whitespace-nowrap font-semibold",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        isUppercase && "tracking-wider uppercase",
      )}
    >
      {children}
    </span>
  );
}
