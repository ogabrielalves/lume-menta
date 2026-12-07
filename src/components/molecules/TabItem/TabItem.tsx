import { useTranslation } from "@/hooks/useTranslation";
import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";
import type { IconName } from "../../particles/Icon";

export type TabItemProps = {
  title: string;
  icon: IconName;
  isActive: boolean;
  isDirty?: boolean;
  dirtyLabel?: string;
  onSelect: () => void;
  onClose: () => void;
};

export function TabItem({
  title,
  icon,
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
        "relative flex h-full shrink-0 items-center border-r border-line whitespace-nowrap",
        isActive ? "text-fg" : "text-muted hover:text-fg",
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={isActive}
        onClick={onSelect}
        className="flex h-full items-center gap-2 border-0 bg-transparent pr-1 pl-3.5 font-mono text-xs text-inherit"
      >
        <span className={isActive ? "text-accent-strong" : "text-dim"}>
          <Icon name={icon} />
        </span>
        <span className={isActive ? "font-semibold" : undefined}>{title}</span>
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
        className="mr-2 ml-1 flex size-5 items-center justify-center rounded border-0 bg-transparent text-dim hover:bg-hover hover:text-fg"
      >
        <Icon name="close" size="sm" />
      </button>
      {isActive && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-accent-strong" />}
    </div>
  );
}
