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
  accent: "rounded-lg bg-accent-soft text-accent-strong",
  warn: "rounded-lg bg-warn-soft text-warn",
  sky: "rounded-lg bg-sky-soft text-sky",
  danger: "rounded-lg bg-danger-soft text-danger",
  neutral: "rounded-lg bg-chip font-semibold text-muted",
};

const SIZE_CLASSES: Record<BadgeSize, string> = {
  sm: "px-2 py-0.5 text-2xs",
  md: "rounded-[10px] px-[11px] py-1.5 text-2xs",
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
        "inline-flex items-center gap-1 font-mono whitespace-nowrap font-semibold",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        isUppercase && "tracking-[0.08em] uppercase",
      )}
    >
      {children}
    </span>
  );
}
