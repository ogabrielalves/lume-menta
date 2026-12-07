import { useTranslation } from "@/hooks/useTranslation";
import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";
import type { IconName } from "../../particles/Icon";

export type TabIconTone = "warn" | "magenta";

export type TabItemProps = {
  title: string;
  icon: IconName;
  iconTone: TabIconTone;
  isActive: boolean;
  isDirty?: boolean;
  dirtyLabel?: string;
  onSelect: () => void;
  onClose: () => void;
};

const ICON_TONE_CLASSES: Record<TabIconTone, string> = {
  warn: "text-warn",
  magenta: "text-magenta",
};

export function TabItem({
  title,
  icon,
  iconTone,
  isActive,
  isDirty = false,
  dirtyLabel,
  onSelect,
  onClose,
}: TabItemProps) {
  const { t } = useTranslation();
  function handleMouseDown(button: number, preventDefault: () => void) {
    const isMiddleButton = button === 1;

    if (isMiddleButton) preventDefault();
  }

  function handleAuxClick(button: number) {
    const isMiddleButton = button === 1;

    if (isMiddleButton) onClose();
  }

  return (
    <div
      onMouseDown={(event) => handleMouseDown(event.button, () => event.preventDefault())}
      onAuxClick={(event) => handleAuxClick(event.button)}
      className={cx(
        "relative flex h-full shrink-0 items-center whitespace-nowrap",
        isActive ? "bg-chip text-fg" : "text-muted hover:text-fg",
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        onClick={onSelect}
        className="flex h-full items-center gap-2.5 border-0 bg-transparent pr-1 pl-4 font-mono text-[12.5px] font-medium text-inherit"
      >
        <span className={cx("flex w-[22px] justify-center", ICON_TONE_CLASSES[iconTone])}>
          <Icon name={icon} />
        </span>
        <span>{title}</span>
        {isDirty && (
          <span
            role="img"
            aria-label={dirtyLabel ?? t("tab.dirty")}
            title={dirtyLabel ?? t("tab.dirty")}
            className="size-1.5 rounded-full bg-warn"
          />
        )}
      </button>
      <button
        type="button"
        aria-label={t("tab.close", { title })}
        onClick={onClose}
        className="mr-3 ml-1 flex size-5 items-center justify-center rounded-md border-0 bg-transparent text-dim hover:bg-hover hover:text-fg"
      >
        <Icon name="close" size="sm" />
      </button>
      {isActive && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent-strong" />}
    </div>
  );
}
