import { Badge } from "@/components/atoms/Badge";
import { IconButton } from "@/components/atoms/IconButton";
import { Spinner } from "@/components/atoms/Spinner";
import { DatabaseIcon } from "@/components/particles/DatabaseIcon";
import { Icon } from "@/components/particles/Icon";
import { isDatabaseEngine } from "@/utils/engines";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { getTagTone } from "@/utils/tags";
import { useTranslation } from "@/hooks/useTranslation";
import { formatBytes, formatConnectionAddress, formatTimeAgo } from "@/utils/format";

type ConnectionListItemProps = {
  connection: SavedConnection;
  isOpening: boolean;
  isDisabled: boolean;
  onOpen: (connection: SavedConnection) => void;
  onEdit: (connection: SavedConnection) => void;
};

export function ConnectionListItem({
  connection,
  isOpening,
  isDisabled,
  onOpen,
  onEdit,
}: ConnectionListItemProps) {
  const { t } = useTranslation();
  const engineIcon = isDatabaseEngine(connection.engine) ? (
    <DatabaseIcon engine={connection.engine} size={24} />
  ) : (
    <Icon name="server" size="lg" />
  );

  return (
    <li className="group flex list-none items-center gap-2 rounded-2xl border border-line bg-card shadow-card hover:border-accent-strong/60 hover:bg-hover">
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => onOpen(connection)}
        className="flex min-h-[70px] min-w-0 flex-1 items-center gap-4 border-0 bg-transparent py-3.5 pr-2 pl-[18px] text-left text-inherit"
      >
        <span className="flex w-11 shrink-0 items-center justify-center">
          {isOpening ? <Spinner /> : engineIcon}
        </span>
        <span className="flex min-w-0 flex-[0_1_260px] flex-col gap-1">
          <span className="flex items-center gap-2 text-[14.5px] font-semibold">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: connection.color }}
            />
            <span className="truncate">{connection.name}</span>
          </span>
          <span className="truncate font-mono text-xs text-dim">
            {formatConnectionAddress(connection)}
          </span>
        </span>
        <span className="flex shrink-0 gap-1.5">
          {connection.tags.map((tag) => (
            <Badge key={tag} variant={getTagTone(tag)} isUppercase>
              {tag}
            </Badge>
          ))}
        </span>
        <span className="w-20 shrink-0 text-right font-mono text-[12.5px] text-muted">
          {formatBytes(connection.lastSizeBytes)}
        </span>
        <span className="flex-1" />
        <span className="shrink-0 text-[12.5px] whitespace-nowrap text-dim">
          {formatTimeAgo(connection.lastUsedAt, Date.now(), t)}
        </span>
        <span className="flex shrink-0 -translate-x-[5px] items-center text-accent-strong opacity-0 transition-[opacity,transform] group-focus-within:translate-x-0 group-focus-within:opacity-100 group-hover:translate-x-0 group-hover:opacity-100">
          <Icon name="next" />
        </span>
      </button>
      <span className="pr-3 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <IconButton
          icon="pencil"
          label={t("connections.edit", { name: connection.name })}
          tone="muted"
          iconSize="md"
          onClick={() => onEdit(connection)}
        />
      </span>
    </li>
  );
}
