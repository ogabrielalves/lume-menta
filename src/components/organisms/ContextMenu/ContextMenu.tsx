import { useTranslation } from "@/hooks/useTranslation";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";
import type { IconName } from "../../particles/Icon";
import { Divider } from "../../particles/Divider";

export type ContextMenuItem = {
  id: string;
  label: string;
  icon?: IconName;
  isDanger?: boolean;
  isMono?: boolean;
};

export type ContextMenuEntry = ContextMenuItem | "separator";

export type ContextMenuProps = {
  title: string;
  x: number;
  y: number;
  entries: ContextMenuEntry[];
  onSelect: (id: string) => void;
  onClose: () => void;
};

const ITEM_HEIGHT = 32;
const SEPARATOR_HEIGHT = 13;
const TITLE_HEIGHT = 34;
const MENU_PADDING = 12;
const VIEWPORT_MARGIN = 8;
const MENU_WIDTH = 262;

function estimateHeight(entries: ContextMenuEntry[]): number {
  const separatorCount = entries.filter((entry) => entry === "separator").length;
  const itemCount = entries.length - separatorCount;

  return TITLE_HEIGHT + MENU_PADDING + itemCount * ITEM_HEIGHT + separatorCount * SEPARATOR_HEIGHT;
}

export function ContextMenu({ title, x, y, entries, onSelect, onClose }: ContextMenuProps) {
  const { t } = useTranslation();
  useEscapeKey(onClose);

  const maxTop = window.innerHeight - estimateHeight(entries) - VIEWPORT_MARGIN;
  const maxLeft = window.innerWidth - MENU_WIDTH - VIEWPORT_MARGIN;
  const top = Math.max(VIEWPORT_MARGIN, Math.min(y, maxTop));
  const left = Math.max(VIEWPORT_MARGIN, Math.min(x, maxLeft));

  return (
    <>
      <button
        type="button"
        aria-label={t("contextMenu.close")}
        tabIndex={-1}
        onClick={onClose}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
        className="fixed inset-0 z-20 cursor-default border-0 bg-transparent"
      />
      <div
        role="menu"
        aria-label={title}
        className="fixed z-30 flex w-[262px] animate-pop flex-col rounded-[10px] border border-line-strong bg-raised p-1.5 text-[13px] shadow-menu"
        style={{ top, left }}
      >
        <div className="px-2.5 pt-1.5 pb-2 font-mono text-2xs font-semibold text-fg">{title}</div>
        {entries.map((entry, index) => {
          const isSeparator = entry === "separator";

          if (isSeparator) return <Divider key={`separator-${index}`} />;

          return (
            <button
              key={entry.id}
              type="button"
              role="menuitem"
              onClick={() => onSelect(entry.id)}
              className={cx(
                "flex h-8 items-center gap-3 rounded-md border-0 bg-transparent px-2.5 text-left hover:bg-hover",
                entry.isDanger ? "text-danger" : "text-fg",
                entry.isMono && "font-mono text-xs",
              )}
            >
              {entry.icon ? (
                <span className={entry.isDanger ? "" : "text-muted"}>
                  <Icon name={entry.icon} />
                </span>
              ) : (
                <span className="w-4" />
              )}
              {entry.label}
            </button>
          );
        })}
      </div>
    </>
  );
}
