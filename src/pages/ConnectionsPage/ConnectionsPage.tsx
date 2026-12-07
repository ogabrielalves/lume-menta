import { useCallback, useEffect, useMemo, useState } from "react";
import { useActivityStore } from "@/stores/activityStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useTabStore } from "@/stores/tabStore";
import { useAsyncData } from "@/hooks/useAsyncData";
import * as appService from "@/services/appService";
import { computeStats, formatCompactNumber, getGreeting, getRecentTables } from "@/utils/activity";
import type { RecentTable } from "@/utils/activity";
import { formatTimeAgo } from "@/utils/format";
import { DEFAULT_ENGINE, isDatabaseEngine } from "@/utils/engines";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { Spinner } from "@/components/atoms/Spinner";
import { SegmentedControl } from "@/components/molecules/SegmentedControl";
import { IconButton } from "@/components/atoms/IconButton";
import { SearchInput } from "@/components/molecules/SearchInput";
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
import { ActivityPanel } from "./ActivityPanel";
import { ConnectionListItem } from "./ConnectionListItem";
import { HomeHero } from "./HomeHero";
import { QuickAccessPanel } from "./QuickAccessPanel";
import { StarField } from "@/components/particles/StarField";
import { StatsRow } from "./StatsRow";
import type { Stat } from "./StatsRow";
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
  const activityEvents = useActivityStore((state) => state.events);
  const activeSession = useSessionStore((state) => state.session);
  const openQueryTab = useTabStore((state) => state.openQuery);
  const openTableTab = useTabStore((state) => state.openTable);
  const loadVersion = useCallback(() => appService.getAppVersion(), []);
  const { data: appVersion } = useAsyncData(loadVersion);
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
    const importedEngine = params.engine ?? DEFAULT_ENGINE;
    const engine = isDatabaseEngine(importedEngine) ? importedEngine : DEFAULT_ENGINE;

    goTo({ name: "connectionForm", engine, editing: null, prefill: params });
  }

  async function handleOpen(connection: SavedConnection, afterOpen?: () => void) {
    setOpeningId(connection.id);

    try {
      const opened = await connectionService.openSavedConnection(connection.id);
      startSession(opened.sessionId, opened.connection);
      afterOpen?.();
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

  const now = Date.now();
  const stats = computeStats(activityEvents, now);
  const lastConnection = connections
    .filter((connection) => connection.lastUsedAt !== null)
    .sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0))[0];
  const hasLastConnection = lastConnection !== undefined;
  const feedEvents = activityEvents.filter((event) => event.kind !== "read").slice(0, 7);
  const recentTables = getRecentTables(activityEvents, 4).filter((item) =>
    connections.some((connection) => connection.id === item.connectionId),
  );
  const hasRecentTables = recentTables.length > 0;
  const hasChange = stats.queriesChangePercent !== null;
  const isChangePositive = (stats.queriesChangePercent ?? 0) >= 0;
  const changeSign = isChangePositive ? "+" : "-";
  const changeHint = hasChange
    ? `${changeSign}${Math.abs(stats.queriesChangePercent ?? 0)}% vs. ontem`
    : "sem dados de ontem";
  const homeStats: Stat[] = [
    {
      label: "Conexões salvas",
      value: String(connections.length).padStart(2, "0"),
      hint: activeSession ? "1 ativa agora" : "nenhuma ativa agora",
      isHintHighlighted: activeSession !== null,
    },
    {
      label: "Consultas hoje",
      value: String(stats.queriesToday),
      hint: changeHint,
      isHintHighlighted: hasChange && isChangePositive,
    },
    {
      label: "Linhas lidas",
      value: formatCompactNumber(stats.rowsLast7Days),
      hint: "últimos 7 dias",
      isHintHighlighted: false,
    },
    {
      label: "Latência média",
      value: stats.averageLatencyMs === null ? "—" : `${stats.averageLatencyMs} ms`,
      hint: "consultas e leituras",
      isHintHighlighted: false,
    },
  ];

  function handleOpenQuery() {
    if (!hasLastConnection) return;

    void handleOpen(lastConnection, () => openQueryTab());
  }

  function handleOpenRecentTable(item: RecentTable) {
    const connection = connections.find((candidate) => candidate.id === item.connectionId);

    if (!connection) return;

    void handleOpen(connection, () => openTableTab(item.table));
  }

  function renderSavedList() {
    if (isLoading) return <Spinner />;
    if (error) return <ErrorMessage message={error} />;
    if (hasNoMatches) {
      return <p className="px-2.5 py-2 text-sm text-muted">Nada encontrado para esse filtro.</p>;
    }

    return filteredConnections.map((connection) => (
      <ConnectionListItem
        key={connection.id}
        connection={connection}
        isOpening={openingId === connection.id}
        isDisabled={isOpeningAny}
        onOpen={(item) => void handleOpen(item)}
        onEdit={handleEdit}
      />
    ));
  }

  const sortLabel = sortBy === "lastUsed" ? "Ordenado por último uso" : "Ordenado por nome";

  return (
    <AppFrame
      crumbs={["Lume", "Conexões"]}
      activeNav="home"
      onNavigate={{ home: () => undefined }}
      background={<StarField />}
    >
      <div className="flex min-h-0 flex-1 gap-[22px] overflow-auto px-6 pt-[22px] pb-5">
        <section className="flex min-w-0 flex-1 animate-fade-up flex-col gap-4">
          <HomeHero
            greeting={getGreeting(now)}
            savedCount={connections.length}
            lastConnectionName={hasLastConnection ? lastConnection.name : null}
            lastConnectionTimeAgo={
              hasLastConnection ? formatTimeAgo(lastConnection.lastUsedAt) : null
            }
            canOpenQuery={hasLastConnection && !isOpeningAny}
            onNewConnection={handleNewConnection}
            onOpenQuery={handleOpenQuery}
          />

          <StatsRow stats={homeStats} />

          <div className="flex items-center gap-3.5 px-0.5 pt-0.5">
            <h2 className="text-[22px] font-semibold tracking-tight">Suas conexões</h2>
            <span className="font-mono text-[11.5px] text-dim">
              {String(connections.length).padStart(2, "0")}
            </span>
            <span className="flex-1" />
            <div className="w-[220px]">
              <SearchInput
                label="Filtrar conexões"
                placeholder="Filtrar por nome ou host"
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
            <IconButton
              icon="link"
              label="Importar de URL"
              tone="muted"
              iconSize="md"
              onClick={() => setIsImportOpen(true)}
            />
          </div>

          <div className="flex flex-col gap-1">
            <button
              type="button"
              onClick={handleNewConnection}
              className="flex h-[58px] items-center gap-[13px] rounded-xl border border-dashed border-accent-strong bg-accent-soft px-3.5 text-left text-inherit hover:bg-accent-faint"
            >
              <span className="flex size-[34px] items-center justify-center rounded-[10px] bg-accent text-accent-ink">
                <Icon name="plus" size="lg" strokeWidth={2} />
              </span>
              <span className="flex flex-col gap-px">
                <span className="text-[13.5px] font-semibold">Nova conexão</span>
                <span className="text-[11.5px] text-muted">
                  Postgres, MySQL, SQL Server, SQLite, Mongo ou Redis
                </span>
              </span>
            </button>
            {renderSavedList()}
          </div>
        </section>

        <aside className="flex w-[372px] shrink-0 animate-slide-in flex-col gap-3.5">
          <ActivityPanel events={feedEvents} now={now} />
          {hasRecentTables && (
            <QuickAccessPanel tables={recentTables} onOpen={handleOpenRecentTable} />
          )}
          <div className="min-h-10 flex-1 rounded-[10px] border border-line bg-hatching" />
          <span className="px-0.5 font-mono text-[11px] text-dim">
            Lume Menta {appVersion ?? ""}
          </span>
        </aside>
      </div>

      {isImportOpen && (
        <ImportUrlModal onClose={() => setIsImportOpen(false)} onImport={handleImport} />
      )}
    </AppFrame>
  );
}
