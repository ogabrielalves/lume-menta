import { useEffect, useMemo, useState } from "react";
import { DEFAULT_ENGINE, isDatabaseEngine } from "@/utils/engines";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { Spinner } from "@/components/atoms/Spinner";
import { SegmentedControl } from "@/components/molecules/SegmentedControl";
import { IconButton } from "@/components/atoms/IconButton";
import { SearchInput } from "@/components/molecules/SearchInput";
import { Button } from "@/components/atoms/Button";
import { Icon } from "@/components/particles/Icon";
import { useNotifications } from "@/hooks/useNotifications";
import { useSessionStarter } from "@/hooks/useSessionStarter";
import * as connectionService from "@/services/connectionService";
import { ApiError, getErrorMessage } from "@/services/tauri";
import { useConnectionStore } from "@/stores/connectionStore";
import { useNavigationStore } from "@/stores/navigationStore";

import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { PRESET_TAGS } from "@/utils/tags";
import { AppFrame } from "@/pages/AppFrame";
import { ConnectionListItem } from "./ConnectionListItem";
import { ImportUrlModal } from "./ImportUrlModal";

const ALL_TAGS = "all";

const TAG_FILTER_OPTIONS = [
  { value: ALL_TAGS, label: "Todas" },
  ...PRESET_TAGS.map((tag) => ({ value: tag, label: tag })),
];

type SortKey = "lastUsed" | "name";

function sortConnections(connections: SavedConnection[], sortBy: SortKey): SavedConnection[] {
  const sorted = [...connections];

  if (sortBy === "name") return sorted.sort((a, b) => a.name.localeCompare(b.name));

  return sorted.sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0));
}

export function ConnectionsPage() {
  const { connections, isLoading, error, loadConnections } = useConnectionStore();
  const goTo = useNavigationStore((state) => state.goTo);
  const notifications = useNotifications();
  const startSession = useSessionStarter();
  const [filter, setFilter] = useState("");
  const [openingId, setOpeningId] = useState<string | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [tagFilter, setTagFilter] = useState(ALL_TAGS);
  const [sortBy, setSortBy] = useState<SortKey>("lastUsed");

  useEffect(() => {
    void loadConnections();
  }, [loadConnections]);

  const filteredConnections = useMemo(() => {
    const query = filter.trim().toLowerCase();
    const matching = connections.filter((connection) => {
      const searchable = [
        connection.name,
        connection.host,
        connection.database,
        ...connection.tags,
      ];
      const matchesQuery = searchable.some((field) => field.toLowerCase().includes(query));
      const matchesTag = tagFilter === ALL_TAGS || connection.tags.includes(tagFilter);

      return matchesQuery && matchesTag;
    });

    return sortConnections(matching, sortBy);
  }, [connections, filter, tagFilter, sortBy]);

  const isOpeningAny = openingId !== null;
  const hasConnections = connections.length > 0;
  const hasNoMatches = hasConnections && filteredConnections.length === 0;

  function handleToggleSort() {
    setSortBy((current) => (current === "lastUsed" ? "name" : "lastUsed"));
  }

  function handleNewConnection() {
    goTo({ name: "connectionType" });
  }

  function handleEdit(connection: SavedConnection) {
    goTo({
      name: "connectionForm",
      engine: isDatabaseEngine(connection.engine) ? connection.engine : DEFAULT_ENGINE,
      editing: connection,
      prefill: null,
    });
  }

  function handleImport(params: Partial<ConnectionParams>) {
    setIsImportOpen(false);
    goTo({ name: "connectionForm", engine: DEFAULT_ENGINE, editing: null, prefill: params });
  }

  async function handleOpen(connection: SavedConnection) {
    setOpeningId(connection.id);

    try {
      const opened = await connectionService.openSavedConnection(connection.id);
      startSession(opened.sessionId, opened.connection);
      notifications.success(
        "Conectado",
        `${opened.connection.name} · ${opened.connection.host}:${opened.connection.port}`,
        { icon: "plug" },
      );
    } catch (caught) {
      const isPasswordMissing = caught instanceof ApiError && caught.kind === "passwordRequired";

      if (isPasswordMissing) {
        notifications.info("Senha necessária", "Digite a senha para conectar.");
        handleEdit(connection);
      } else {
        notifications.error("Falha na conexão", getErrorMessage(caught));
      }
    } finally {
      setOpeningId(null);
    }
  }

  function renderSavedList() {
    if (isLoading) return <Spinner />;
    if (error) return <ErrorMessage message={error} />;
    if (!hasConnections) {
      return (
        <p className="px-2.5 py-2 text-sm leading-normal text-muted">
          Nenhuma conexão salva ainda. Crie a primeira em “Nova conexão”.
        </p>
      );
    }
    if (hasNoMatches) {
      return <p className="px-2.5 py-2 text-sm text-muted">Nada encontrado para esse filtro.</p>;
    }

    return (
      <ul className="flex flex-col border-t border-line">
        {filteredConnections.map((connection) => (
          <ConnectionListItem
            key={connection.id}
            connection={connection}
            isOpening={openingId === connection.id}
            isDisabled={isOpeningAny}
            onOpen={handleOpen}
            onEdit={handleEdit}
          />
        ))}
      </ul>
    );
  }

  const sortLabel = sortBy === "lastUsed" ? "Ordenado por último uso" : "Ordenado por nome";
  const savedLabel = `${String(connections.length).padStart(2, "0")} ${
    connections.length === 1 ? "salva" : "salvas"
  }`;

  return (
    <AppFrame crumbs={["Lume", "Conexões"]} activeNav="home" onNavigate={{ home: () => undefined }}>
      <div className="relative flex-1 overflow-auto bg-dotgrid">
        <div className="flex max-w-5xl animate-fade-up flex-col gap-5 px-[26px] pt-[26px] pb-10">
          <header className="flex items-end justify-between gap-4">
            <div className="flex flex-col gap-1">
              <span className="flex items-center gap-1.5 text-3xs font-semibold tracking-caps text-muted uppercase">
                <span className="size-1 bg-accent-strong" />
                Espaço de trabalho · Lume
              </span>
              <h1 className="text-5xl leading-none font-bold tracking-tighter">Conexões</h1>
            </div>
            <span className="pb-1.5 font-mono text-xs text-dim">{savedLabel}</span>
          </header>

          <div className="flex items-center gap-2">
            <div className="flex-1">
              <SearchInput
                label="Filtrar conexões"
                placeholder="Filtrar por nome, host ou etiqueta"
                value={filter}
                onChange={setFilter}
              />
            </div>
            <SegmentedControl
              label="Filtrar por etiqueta"
              options={TAG_FILTER_OPTIONS}
              value={tagFilter}
              onChange={setTagFilter}
            />
            <IconButton
              icon="sort"
              label={sortLabel}
              tone="muted"
              iconSize="md"
              onClick={handleToggleSort}
            />
            <Button onClick={() => setIsImportOpen(true)}>
              <Icon name="link" />
              Importar de URL
            </Button>
          </div>

          <button
            type="button"
            onClick={handleNewConnection}
            className="flex items-center gap-4 rounded-lg border border-line-strong bg-card px-4 py-3.5 text-left text-inherit hover:border-line-hover hover:bg-hover"
          >
            <span className="flex size-8 items-center justify-center rounded-[7px] bg-accent text-accent-ink">
              <Icon name="plus" size="lg" strokeWidth={2} />
            </span>
            <span className="flex flex-col gap-0.5">
              <span className="text-[13px] font-semibold">Nova conexão</span>
              <span className="text-xs text-muted">
                Postgres, MySQL, SQL Server, SQLite, Mongo ou Redis
              </span>
            </span>
          </button>

          {renderSavedList()}
        </div>
      </div>

      {isImportOpen && (
        <ImportUrlModal onClose={() => setIsImportOpen(false)} onImport={handleImport} />
      )}
    </AppFrame>
  );
}
