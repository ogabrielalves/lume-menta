import type { InputHTMLAttributes } from "react";
import { cx } from "@/utils/classNames";

export type InputVariant = "default" | "surface" | "form";

export type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "className"> & {
  variant?: InputVariant;
  isMono?: boolean;
};

const VARIANT_CLASSES: Record<InputVariant, string> = {
  default: "h-10 rounded-xl bg-field",
  surface: "h-10 rounded-xl bg-card shadow-card",
  form: "h-11 rounded-2xl bg-chip",
};

export function Input({ variant = "default", isMono = false, ...rest }: InputProps) {
  return (
    <input
      {...rest}
      className={cx(
        "w-full min-w-0 border border-line-strong px-3.5 text-[13.5px] text-fg hover:border-line-hover focus:border-accent-strong focus:outline-none disabled:opacity-45",
        VARIANT_CLASSES[variant],
        isMono && "font-mono",
      )}
    />
  );
}
