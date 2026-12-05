import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/utils/classNames";
import { Spinner } from "../Spinner";

export type ButtonVariant = "primary" | "secondary" | "danger" | "dangerOutline";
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
  primary: "border-0 bg-accent px-4 font-semibold text-accent-ink enabled:hover:bg-accent-hover",
  secondary:
    "border border-line-strong bg-field px-3.5 text-fg enabled:hover:border-line-hover enabled:hover:bg-hover",
  danger: "border-0 bg-danger-solid px-4 font-semibold text-danger-ink enabled:hover:opacity-90",
  dangerOutline:
    "border border-line-strong bg-field px-3.5 text-danger enabled:hover:border-danger-line enabled:hover:bg-danger-soft",
};

const ACTIVE_CLASSES = "border-accent-strong bg-accent-soft font-semibold text-accent-strong";

const SIZE_CLASSES: Record<ButtonSize, string> = {
  md: "h-9 rounded-[7px] text-[13px]",
  lg: "h-10 rounded-[7px] text-[13px]",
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
