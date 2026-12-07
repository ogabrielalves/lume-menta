import type { InputHTMLAttributes } from "react";
import { cx } from "@/utils/classNames";

export type InputVariant = "default" | "surface";

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & {
  variant?: InputVariant;
  isMono?: boolean;
};

const VARIANT_CLASSES: Record<InputVariant, string> = {
  default: "bg-field",
  surface: "bg-card",
};

export function Input({ variant = "default", isMono = false, ...rest }: InputProps) {
  return (
    <input
      {...rest}
      className={cx(
        "h-[38px] w-full min-w-0 rounded-[7px] border border-line-strong px-3 text-[13px] text-fg hover:border-line-hover focus:border-accent-strong focus:outline-none disabled:opacity-45",
        VARIANT_CLASSES[variant],
        isMono && "font-mono",
      )}
    />
  );
}
