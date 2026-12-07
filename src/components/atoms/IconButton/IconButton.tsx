import type { ButtonHTMLAttributes } from "react";
import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";
import type { IconName, IconSize } from "../../particles/Icon";

export type IconButtonTone = "default" | "muted";

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "className" | "children"
> & {
  icon: IconName;
  label: string;
  tone?: IconButtonTone;
  iconSize?: IconSize;
  shouldShowOnHoverOnly?: boolean;
};

const TONE_CLASSES: Record<IconButtonTone, string> = {
  default: "text-muted",
  muted: "text-dim",
};

export function IconButton({
  icon,
  label,
  tone = "default",
  iconSize = "md",
  type = "button",
  ...rest
}: IconButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      aria-label={label}
      title={label}
      className={cx(
        "flex size-10 shrink-0 items-center justify-center rounded-xl border-0 bg-transparent enabled:hover:bg-hover enabled:hover:text-fg disabled:opacity-45",
        TONE_CLASSES[tone],
      )}
    >
      <Icon name={icon} size={iconSize} />
    </button>
  );
}
