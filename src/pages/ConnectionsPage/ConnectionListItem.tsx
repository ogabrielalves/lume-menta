import { Badge } from "@/components/atoms/Badge";
import { IconButton } from "@/components/atoms/IconButton";
import { Spinner } from "@/components/atoms/Spinner";
import { DatabaseIcon } from "@/components/particles/DatabaseIcon";
import { Icon } from "@/components/particles/Icon";
import { isDatabaseEngine } from "@/utils/engines";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { getTagTone } from "@/utils/tags";
import { formatConnectionAddress, formatTimeAgo } from "@/utils/format";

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
  const engineIcon = isDatabaseEngine(connection.engine) ? (
    <DatabaseIcon engine={connection.engine} size={20} />
  ) : (
    <Icon name="server" size="lg" />
  );

  return (
    <li className="group flex items-center gap-2 border-b border-line hover:bg-hover">
      <button
        type="button"
        disabled={isDisabled}
        onClick={() => onOpen(connection)}
        className="flex min-h-[58px] min-w-0 flex-1 items-center gap-4 border-0 bg-transparent py-2 pr-2 pl-7 text-left text-inherit"
      >
        <span className="flex size-[34px] shrink-0 items-center justify-center rounded-lg border border-line-strong bg-card">
          {isOpening ? <Spinner /> : engineIcon}
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: connection.color }}
            />
            <span className="truncate">{connection.name}</span>
          </span>
          <span className="truncate font-mono text-2xs text-dim">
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
        <span className="w-24 shrink-0 text-right font-mono text-xs whitespace-nowrap text-muted">
          {formatTimeAgo(connection.lastUsedAt)}
        </span>
      </button>
      <span className="pr-3 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <IconButton
          icon="pencil"
          label={`Editar ${connection.name}`}
          tone="muted"
          iconSize="md"
          onClick={() => onEdit(connection)}
        />
      </span>
    </li>
  );
}
