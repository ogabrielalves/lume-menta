import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/utils/classNames";
import { Spinner } from "../Spinner";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "dangerOutline";
export type ButtonSize = "md" | "lg";

export type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  isActive?: boolean;
  isFullWidth?: boolean;
};

const BASE =
  "inline-flex items-center justify-center gap-2 whitespace-nowrap font-medium disabled:cursor-not-allowed disabled:opacity-45";

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "border-0 bg-accent px-4 font-semibold text-accent-ink shadow-glow enabled:hover:bg-accent-hover",
  secondary:
    "border border-line-strong bg-chip px-4 text-fg enabled:hover:border-line-hover enabled:hover:bg-hover",
  ghost: "border-0 bg-transparent px-2.5 text-muted enabled:hover:bg-hover enabled:hover:text-fg",
  danger: "border-0 bg-danger-solid px-4 font-semibold text-danger-ink enabled:hover:opacity-90",
  dangerOutline:
    "border border-line-strong bg-chip px-4 text-danger enabled:hover:border-danger-line enabled:hover:bg-danger-soft",
};

const ACTIVE_CLASSES = "border-accent-strong bg-accent-soft font-semibold text-accent-strong";

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "h-[38px] rounded-xl text-[13.5px]",
  lg: "h-11 rounded-xl text-[13.5px]",
};

export function Button({
  variant = "secondary",
  size = "md",
  isLoading = false,
  isActive = false,
  isFullWidth = false,
  type = "button",
  disabled,
  children,
  ...rest
}: ButtonProps) {
  const isDisabled = disabled || isLoading;
  const shouldShowActiveStyle = isActive && variant === "secondary";

  return (
    <button
      {...rest}
      type={type}
      disabled={isDisabled}
      aria-busy={isLoading}
      className={cx(
        BASE,
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        shouldShowActiveStyle && ACTIVE_CLASSES,
        isFullWidth && "w-full",
      )}
    >
      {isLoading ? <Spinner /> : children}
    </button>
  );
}
