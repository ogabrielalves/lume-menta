import { useState } from "react";
import type { MouseEvent } from "react";
import { IconButton } from "@/components/atoms/IconButton";
import { Icon } from "@/components/particles/Icon";
import type { IconName } from "@/components/particles/Icon";
import type { ObjectKind } from "@/types/generated/ObjectKind";
import { cx } from "@/utils/classNames";
import { useTranslation } from "@/hooks/useTranslation";
import { TableColumnsList } from "./TableColumnsList";

const KIND_ICONS: Record<ObjectKind, IconName> = {
  table: "table",
  view: "eye",
  function: "sigma",
  trigger: "bolt",
};

const KIND_COLORS: Record<ObjectKind, string | null> = {
  table: null,
  view: "text-warn",
  function: "text-accent-strong",
  trigger: "text-orange",
};

type TableListItemProps = {
  sessionId: string;
  name: string;
  kind: ObjectKind;
  isCurrent: boolean;
  onOpen: (name: string) => void;
  onOpenMenu: (event: MouseEvent, name: string) => void;
};

export function TableListItem({
  sessionId,
  name,
  kind,
  isCurrent,
  onOpen,
  onOpenMenu,
}: TableListItemProps) {
  const { t } = useTranslation();
  const [isExpanded, setIsExpanded] = useState(false);
  const isRoutine = kind === "function" || kind === "trigger";

  if (isRoutine) {
    return (
      <button
        type="button"
        onClick={() => onOpen(name)}
        className="flex h-[34px] shrink-0 items-center gap-2.5 rounded-lg border border-transparent bg-transparent pr-2.5 pl-3 text-left text-[13px] text-fg-soft hover:bg-hover"
      >
        <span className={KIND_COLORS[kind] ?? "text-dim"}>
          <Icon name={KIND_ICONS[kind]} />
        </span>
        <span className="truncate">{name}</span>
      </button>
    );
  }

  return (
    <div className="flex shrink-0 flex-col">
      <div
        onContextMenu={(event) => onOpenMenu(event, name)}
        className={cx(
          "group flex h-[34px] shrink-0 items-center rounded-lg border",
          isCurrent
            ? "border-line-strong bg-card text-fg"
            : "border-transparent text-fg-soft hover:bg-hover",
        )}
      >
        <button
          type="button"
          aria-expanded={isExpanded}
          aria-label={
            isExpanded ? t("tableList.collapse", { name }) : t("tableList.expand", { name })
          }
          onClick={() => setIsExpanded((current) => !current)}
          className="flex h-full w-7 shrink-0 items-center justify-center border-0 bg-transparent text-dim hover:text-fg"
        >
          <span className={cx("flex transition-transform", isExpanded && "rotate-90")}>
            <Icon name="next" size="sm" />
          </span>
        </button>
        <button
          type="button"
          aria-current={isCurrent ? "page" : undefined}
          onClick={() => onOpen(name)}
          className={cx(
            "flex h-full min-w-0 flex-1 items-center gap-2.5 border-0 bg-transparent pr-2.5 pl-0.5 text-left text-[13px] text-inherit",
            isCurrent && "font-semibold",
          )}
        >
          <span className={KIND_COLORS[kind] ?? (isCurrent ? "text-accent-strong" : "text-dim")}>
            <Icon name={KIND_ICONS[kind]} />
          </span>
          <span className="truncate">{name}</span>
        </button>
        <span
          className={cx(
            "opacity-0 group-hover:opacity-100 focus-within:opacity-100",
            isCurrent && "opacity-100",
          )}
        >
          <IconButton
            icon="dots"
            label={t("common.optionsFor", { name })}
            tone="muted"
            aria-haspopup="menu"
            onClick={(event) => onOpenMenu(event, name)}
          />
        </span>
      </div>
      {isExpanded && <TableColumnsList sessionId={sessionId} table={name} />}
    </div>
  );
}
