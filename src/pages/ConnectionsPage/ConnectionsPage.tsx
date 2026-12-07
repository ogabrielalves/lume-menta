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
import { useTranslation } from "@/hooks/useTranslation";
import { useSessionStarter } from "@/hooks/useSessionStarter";
import * as connectionService from "@/services/connectionService";
import { ApiError, getErrorMessage } from "@/services/tauri";
import { useConnectionStore } from "@/stores/connectionStore";
import { useNavigationStore } from "@/stores/navigationStore";

import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { getTagTone } from "@/utils/tags";
import type { Translate } from "@/utils/translate";
import { AppFrame } from "@/pages/AppFrame";
import { ActivityPanel } from "./ActivityPanel";
import { ConnectionListItem } from "./ConnectionListItem";
import { HomeHero } from "./HomeHero";
import { QuickAccessPanel } from "./QuickAccessPanel";
import { StatsRow } from "./StatsRow";
import type { Stat } from "./StatsRow";
import { ImportUrlModal } from "./ImportUrlModal";

const ALL_TAGS = "all";

function buildTagFilterOptions(t: Translate) {
  return [
    { value: ALL_TAGS, label: t("connections.allTags") },
    { value: getTagTone(t("tag.production")), label: t("tag.production") },
    { value: getTagTone(t("tag.development")), label: t("tag.development") },
  ];
}

type SortKey = "lastUsed" | "name";

function sortConnections(connections: SavedConnection[], sortBy: SortKey): SavedConnection[] {
  const sorted = [...connections];

  if (sortBy === "name") return sorted.sort((a, b) => a.name.localeCompare(b.name));

  return sorted.sort((a, b) => (b.lastUsedAt ?? 0) - (a.lastUsedAt ?? 0));
}

export function ConnectionsPage() {
  const { connections, isLoading, error, loadConnections } = useConnectionStore();
  const { t } = useTranslation();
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
      const isAllTags = tagFilter === ALL_TAGS;
      const matchesTag = isAllTags || connection.tags.some((tag) => getTagTone(tag) === tagFilter);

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
        t("connections.connected"),
        `${opened.connection.name} · ${opened.connection.host}:${opened.connection.port}`,
        { icon: "plug" },
      );
    } catch (caught) {
      const isPasswordMissing = caught instanceof ApiError && caught.kind === "passwordRequired";

      if (isPasswordMissing) {
        notifications.info(t("connections.passwordRequired"), t("connections.enterPassword"));
        handleEdit(connection);
      } else {
        notifications.error(t("connections.connectionFailed"), getErrorMessage(caught));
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
    ? t("stats.changeVsYesterday", {
        change: `${changeSign}${Math.abs(stats.queriesChangePercent ?? 0)}`,
      })
    : t("stats.noYesterdayData");
  const homeStats: Stat[] = [
    {
      label: t("stats.savedConnections"),
      value: String(connections.length).padStart(2, "0"),
      hint: activeSession ? t("stats.oneActive") : t("stats.noneActive"),
      icon: "connection",
      tone: "sky",
      isHintHighlighted: activeSession !== null,
    },
    {
      label: t("stats.queriesToday"),
      value: String(stats.queriesToday),
      hint: changeHint,
      icon: "code",
      tone: "magenta",
      isHintHighlighted: hasChange && isChangePositive,
    },
    {
      label: t("stats.rowsRead"),
      value: formatCompactNumber(stats.rowsLast7Days, t),
      hint: t("stats.last7Days"),
      icon: "table",
      tone: "warn",
      isHintHighlighted: false,
    },
    {
      label: t("stats.averageLatency"),
      value: stats.averageLatencyMs === null ? "—" : `${stats.averageLatencyMs} ms`,
      hint: t("stats.queriesAndReads"),
      icon: "bolt",
      tone: "accent",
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
      return <p className="px-2.5 py-2 text-sm text-muted">{t("connections.noMatches")}</p>;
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

  const isSortedByLastUse = sortBy === "lastUsed";
  const sortLabel = isSortedByLastUse
    ? t("connections.sortedByLastUse")
    : t("connections.sortedByName");

  return (
    <AppFrame
      crumbs={["Lume", t("connections.crumb")]}
      activeNav="home"
      onNavigate={{ home: () => undefined }}
    >
      <div className="flex min-h-0 flex-1 flex-wrap content-start gap-6 overflow-auto px-10 py-8">
        <section className="flex min-w-0 flex-[1_1_640px] animate-fade-up flex-col gap-6">
          <HomeHero
            greeting={getGreeting(now, t)}
            savedCount={connections.length}
            lastConnectionName={hasLastConnection ? lastConnection.name : null}
            lastConnectionTimeAgo={
              hasLastConnection ? formatTimeAgo(lastConnection.lastUsedAt, Date.now(), t) : null
            }
            canOpenQuery={hasLastConnection && !isOpeningAny}
            onNewConnection={handleNewConnection}
            onOpenQuery={handleOpenQuery}
          />

          <StatsRow stats={homeStats} />

          <div className="-mb-2.5 flex flex-wrap items-center gap-2.5">
            <h2 className="text-[22px] font-semibold tracking-tight">{t("connections.title")}</h2>
            <span className="font-mono text-xs font-medium text-dim">
              {String(connections.length).padStart(2, "0")}
            </span>
            <span className="flex-1" />
            <div className="w-60">
              <SearchInput
                label={t("connections.filterLabel")}
                placeholder={t("connections.filterPlaceholder")}
                value={filter}
                onChange={setFilter}
              />
            </div>
            <SegmentedControl
              label={t("connections.filterByTag")}
              options={buildTagFilterOptions(t)}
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
              label={t("importUrl.title")}
              tone="muted"
              iconSize="md"
              onClick={() => setIsImportOpen(true)}
            />
          </div>

          <div className="flex flex-col gap-3">
            <button
              type="button"
              onClick={handleNewConnection}
              className="flex items-center gap-4 rounded-2xl border border-dashed border-line-strong bg-card px-[18px] py-3.5 text-left text-inherit shadow-card hover:border-accent-strong hover:bg-hover"
            >
              <span className="flex w-11 items-center justify-center text-accent-strong">
                <Icon name="plus" size="xl" strokeWidth={2} />
              </span>
              <span className="flex flex-col gap-[3px]">
                <span className="text-[14.5px] font-semibold">{t("connections.new")}</span>
                <span className="text-[12.5px] text-muted">{t("connections.newHint")}</span>
              </span>
            </button>
            {renderSavedList()}
          </div>
        </section>

        <aside className="flex min-w-[280px] flex-[0_1_340px] animate-slide-in flex-col gap-5">
          <ActivityPanel events={feedEvents} now={now} />
          {hasRecentTables && (
            <QuickAccessPanel tables={recentTables} onOpen={handleOpenRecentTable} />
          )}
          <span className="px-1 font-mono text-xs text-dim">Lume Menta {appVersion ?? ""}</span>
        </aside>
      </div>

      {isImportOpen && (
        <ImportUrlModal onClose={() => setIsImportOpen(false)} onImport={handleImport} />
      )}
    </AppFrame>
  );
}
