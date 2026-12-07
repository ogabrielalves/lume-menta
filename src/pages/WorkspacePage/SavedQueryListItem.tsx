import type { MouseEvent } from "react";
import { IconButton } from "@/components/atoms/IconButton";
import { Icon } from "@/components/particles/Icon";
import { cx } from "@/utils/classNames";
import { formatTimeAgo } from "@/utils/format";
import { useTranslation } from "@/hooks/useTranslation";
import type { SavedQuery } from "@/utils/savedQueriesStorage";

type SavedQueryListItemProps = {
  query: SavedQuery;
  isCurrent: boolean;
  onOpen: (query: SavedQuery) => void;
  onOpenMenu: (event: MouseEvent, query: SavedQuery) => void;
};

export function SavedQueryListItem({
  query,
  isCurrent,
  onOpen,
  onOpenMenu,
}: SavedQueryListItemProps) {
  const { t } = useTranslation();
  return (
    <div
      onContextMenu={(event) => onOpenMenu(event, query)}
      className={cx(
        "group flex shrink-0 items-center rounded-lg border",
        isCurrent
          ? "border-line-strong bg-card text-fg"
          : "border-transparent text-fg-soft hover:bg-hover",
      )}
    >
      <button
        type="button"
        aria-current={isCurrent ? "page" : undefined}
        onClick={() => onOpen(query)}
        className="flex min-w-0 flex-1 items-center gap-2.5 border-0 bg-transparent py-2 pr-1 pl-3 text-left text-inherit"
      >
        <span className={isCurrent ? "text-accent-strong" : "text-dim"}>
          <Icon name="code" />
        </span>
        <span className="flex min-w-0 flex-col">
          <span className={cx("truncate text-[13px]", isCurrent && "font-semibold")}>
            {query.name}
          </span>
          <span className="truncate text-xs text-dim">
            {formatTimeAgo(query.updatedAt / 1000, Date.now(), t)}
          </span>
        </span>
      </button>
      <span className="opacity-0 group-hover:opacity-100 focus-within:opacity-100">
        <IconButton
          icon="dots"
          label={t("common.optionsFor", { name: query.name })}
          tone="muted"
          aria-haspopup="menu"
          onClick={(event) => onOpenMenu(event, query)}
        />
      </span>
    </div>
  );
}
