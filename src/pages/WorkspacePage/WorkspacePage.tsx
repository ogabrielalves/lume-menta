import { useMemo, useState } from "react";
import type { MouseEvent } from "react";
import { Button } from "@/components/atoms/Button";
import { EmptyState } from "@/components/atoms/EmptyState";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { IconButton } from "@/components/atoms/IconButton";
import { Spinner } from "@/components/atoms/Spinner";
import { TabItem } from "@/components/molecules/TabItem";
import { Badge } from "@/components/atoms/Badge";
import { ColorDot } from "@/components/particles/ColorDot";
import { Icon } from "@/components/particles/Icon";
import { ContextMenu } from "@/components/organisms/ContextMenu";
import { Sidebar } from "@/components/organisms/Sidebar";
import { TabBar } from "@/components/organisms/TabBar";
import { AppFrame } from "@/pages/AppFrame";
import { useNotifications } from "@/hooks/useNotifications";
import { useTranslation } from "@/hooks/useTranslation";
import type { Translate } from "@/utils/translate";
import { useWorkspaceTables } from "@/hooks/useWorkspaceTables";
import * as connectionService from "@/services/connectionService";
import { useSavedQueryStore } from "@/stores/savedQueryStore";
import { useNavigationStore } from "@/stores/navigationStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useTabStore } from "@/stores/tabStore";
import { cx } from "@/utils/classNames";
import { useSqlContext } from "@/hooks/useSqlContext";
import { functionDefinitionSql, isMysql, triggerDefinitionSql } from "@/utils/sql";
import { getErrorMessage } from "@/services/tauri";
import type { SchemaObject } from "@/types/generated/SchemaObject";
import type { SavedQuery } from "@/utils/savedQueriesStorage";
import type { QueryTab } from "@/types/workspace";
import { DatabasePicker } from "./DatabasePicker";
import { QueryView } from "./QueryView";
import type { ContextMenuEntry } from "@/components/organisms/ContextMenu";
import { QueryNameModal } from "./QueryNameModal";
import { SavedQueryListItem } from "./SavedQueryListItem";
import { TableActionModal } from "./TableActionModal";
import { TableDataView } from "./TableDataView";
import { TableDiagramView } from "./TableDiagramView";
import { TableListItem } from "./TableListItem";
import { TableStructureView } from "./TableStructureView";
import { buildTableMenuEntries, buildViewMenuEntries } from "./tableMenu";
import type { TableMenuAction } from "./tableMenu";
import { useTableActions } from "./useTableActions";

type MenuState = { table: string; kind: SchemaObject["kind"]; x: number; y: number };
type SavedMenuState = { query: SavedQuery; x: number; y: number };
type NameDialog = { kind: "save"; tab: QueryTab } | { kind: "rename"; query: SavedQuery };

function hasData(kind: SchemaObject["kind"]): boolean {
  return kind === "table" || kind === "view";
}

function buildSavedQueryMenuEntries(t: Translate): ContextMenuEntry[] {
  return [
    { id: "rename", label: t("savedQueries.rename"), icon: "pencil" },
    "separator",
    { id: "delete", label: t("savedQueries.delete"), icon: "trash", isDanger: true },
  ];
}

export function WorkspacePage() {
  const session = useSessionStore((state) => state.session);
  const endSession = useSessionStore((state) => state.endSession);
  const goTo = useNavigationStore((state) => state.goTo);
  const {
    tabs,
    activeTabId,
    dirtyTables,
    openTable,
    openQuery,
    selectTab,
    closeTab,
    setQuerySql,
    markQuerySaved,
    renameSavedQueryTabs,
    setTableView,
    closeTableTabs,
  } = useTabStore();
  const selectDatabase = useSessionStore((state) => state.selectDatabase);
  const savedQueries = useSavedQueryStore((state) => state.queries);
  const saveQuery = useSavedQueryStore((state) => state.save);
  const removeSavedQuery = useSavedQueryStore((state) => state.remove);
  const renameSavedQuery = useSavedQueryStore((state) => state.rename);
  const notifications = useNotifications();
  const { t } = useTranslation();
  const [filter, setFilter] = useState("");
  const [hiddenTables, setHiddenTables] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [isSavedOpen, setIsSavedOpen] = useState(false);
  const [savedMenu, setSavedMenu] = useState<SavedMenuState | null>(null);
  const [nameDialog, setNameDialog] = useState<NameDialog | null>(null);
  const [savedFilter, setSavedFilter] = useState("");

  const sessionId = session?.id ?? "";
  const { schema, engine, database } = useSqlContext();
  const { objects, error, isLoading, reload } = useWorkspaceTables(sessionId);
  const actions = useTableActions(sessionId, reload, (table) =>
    setHiddenTables((previous) => new Set(previous).add(table)),
  );

  const tableNames = useMemo(
    () => objects.filter((object) => hasData(object.kind)).map((object) => object.name),
    [objects],
  );

  const visibleObjects = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return objects.filter((object) => {
      const isHidden = hasData(object.kind) && hiddenTables.has(object.name);

      return !isHidden && object.name.toLowerCase().includes(query);
    });
  }, [objects, filter, hiddenTables]);

  const visibleSavedQueries = useMemo(() => {
    const query = savedFilter.trim().toLowerCase();

    return savedQueries.filter((saved) => saved.name.toLowerCase().includes(query));
  }, [savedQueries, savedFilter]);

  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const currentTable = activeTab?.kind === "table" ? activeTab.table : null;

  const isMissingSession = session === null;

  if (isMissingSession) {
    return <EmptyState message={t("workspace.noConnection")} />;
  }

  const { connection } = session;
  const connectionLabel = `${connection.name} · ${database}`;
  const canPickDatabase = isMysql(engine) && connection.database === "";
  const shouldChooseDatabase = canPickDatabase && database === "";
  const hasTabs = tabs.length > 0;
  const hasHiddenTables = hiddenTables.size > 0;
  const hasNoTables = objects.length === 0;
  const hasNoMatches = !hasNoTables && visibleObjects.length === 0;
  const isSingleHidden = hiddenTables.size === 1;
  const hiddenLabel = isSingleHidden
    ? t("workspace.hiddenOne", { count: hiddenTables.size })
    : t("workspace.hiddenOther", { count: hiddenTables.size });

  async function handleExit() {
    const sessionToClose = sessionId;
    notifications.neutral(
      t("workspace.disconnected"),
      t("workspace.disconnectedMessage", { name: connection.name }),
      {
        icon: "unplug",
      },
    );
    endSession();
    goTo({ name: "connections" });
    await connectionService.closeConnection(sessionToClose).catch(() => undefined);
  }

  async function handleSelectDatabase(name: string) {
    const hasUnsavedRows = dirtyTables.length > 0;

    if (hasUnsavedRows) {
      notifications.warning(t("workspace.unsavedRows"), t("workspace.unsavedRowsHint"));
      return;
    }

    try {
      await connectionService.selectDatabase(sessionId, name);
      closeTableTabs();
      setHiddenTables(new Set());
      setFilter("");
      selectDatabase(name);
    } catch (caught) {
      notifications.error(t("workspace.databaseFailed"), getErrorMessage(caught));
    }
  }

  function isQueryUnsaved(tab: QueryTab) {
    const hasSql = tab.sql.trim().length > 0;
    const saved = savedQueries.find((query) => query.id === tab.savedQueryId);
    const isSameAsSaved = saved?.sql === tab.sql;

    return hasSql && !isSameAsSaved;
  }

  function handleSaveQuery(tab: QueryTab) {
    const hasSql = tab.sql.trim().length > 0;

    if (!hasSql) return;

    const savedQuery = savedQueries.find((query) => query.id === tab.savedQueryId);

    if (!savedQuery) return setNameDialog({ kind: "save", tab });

    saveQuery(savedQuery.id, savedQuery.name, tab.sql);
    notifications.success(t("savedQueries.saved"), savedQuery.name);
  }

  function handleConfirmName(name: string) {
    const dialog = nameDialog;
    setNameDialog(null);

    if (!dialog) return;

    if (dialog.kind === "save") {
      const savedId = saveQuery(null, name, dialog.tab.sql);
      markQuerySaved(dialog.tab.id, savedId, name);
      notifications.success(t("savedQueries.saved"), name);
      return;
    }

    renameSavedQuery(dialog.query.id, name);
    renameSavedQueryTabs(dialog.query.id, name);
  }

  function handleOpenSavedMenu(event: MouseEvent, query: SavedQuery) {
    event.preventDefault();
    setSavedMenu({ query, x: event.clientX, y: event.clientY });
  }

  function handleSavedMenuSelect(id: string) {
    const query = savedMenu?.query;
    setSavedMenu(null);

    if (!query) return;

    if (id === "rename") setNameDialog({ kind: "rename", query });
    if (id === "delete") removeSavedQuery(query.id);
  }

  function handleOpenSavedQuery(saved: SavedQuery) {
    openQuery(saved.sql, saved.id, saved.name);
  }

  function handleOpenMenu(event: MouseEvent, table: string, kind: SchemaObject["kind"]) {
    event.preventDefault();
    setMenu({ table, kind, x: event.clientX, y: event.clientY });
  }

  function handleMenuSelect(id: string) {
    const table = menu?.table;
    setMenu(null);

    if (table) void actions.handleMenuSelect(id as TableMenuAction, table);
  }

  function handleOpenObject(name: string, kind: SchemaObject["kind"]) {
    if (kind === "function") return openQuery(functionDefinitionSql(schema, name, engine));
    if (kind === "trigger") return openQuery(triggerDefinitionSql(schema, name, engine));

    openTable(name);
  }

  function renderTableList() {
    if (isLoading)
      return (
        <div className="p-3 text-muted">
          <Spinner />
        </div>
      );
    if (error) return <ErrorMessage message={error} />;
    if (shouldChooseDatabase) {
      return <p className="px-2.5 py-2 text-sm text-muted">{t("workspace.chooseDatabaseHint")}</p>;
    }
    if (hasNoTables) {
      return (
        <p className="px-2.5 py-2 text-sm text-muted">{t("workspace.noTables", { schema })}</p>
      );
    }
    if (hasNoMatches)
      return <p className="px-2.5 py-2 text-sm text-muted">{t("workspace.nothingFound")}</p>;

    return visibleObjects.map((object) => (
      <TableListItem
        key={`${object.kind}:${object.name}`}
        sessionId={sessionId}
        name={object.name}
        kind={object.kind}
        isCurrent={hasData(object.kind) && object.name === currentTable}
        onOpen={(name) => handleOpenObject(name, object.kind)}
        onOpenMenu={(event, name) => handleOpenMenu(event, name, object.kind)}
      />
    ));
  }

  const sidebarFooter = (
    <div className="flex h-10 shrink-0 items-center gap-2 border-t border-line px-4">
      <ColorDot color={connection.color} />
      <span className="min-w-0 flex-1 truncate font-mono text-2xs text-muted">
        {connection.name}
      </span>
      {connection.isReadOnly && (
        <Badge variant="warn" isUppercase>
          {t("workspace.readOnly")}
        </Badge>
      )}
      <span className="size-1.5 rounded-full bg-accent-strong" />
    </div>
  );

  const tablesSidebar = (
    <Sidebar
      footer={sidebarFooter}
      toolbar={
        canPickDatabase ? (
          <DatabasePicker
            sessionId={sessionId}
            value={database}
            onSelect={(name) => void handleSelectDatabase(name)}
          />
        ) : null
      }
      title={t("workspace.tablesTitle", { schema })}
      count={objects.length}
      searchLabel={t("workspace.filterTables")}
      searchValue={filter}
      onSearchChange={setFilter}
      headerAction={
        <>
          {hasHiddenTables && (
            <button
              type="button"
              onClick={() => setHiddenTables(new Set())}
              className="border-0 bg-transparent text-xs text-muted underline"
            >
              {hiddenLabel}
            </button>
          )}
          <IconButton
            icon="refresh"
            label={t("workspace.refreshTables")}
            tone="muted"
            onClick={reload}
          />
        </>
      }
    >
      {renderTableList()}
    </Sidebar>
  );

  const hasSavedQueries = visibleSavedQueries.length > 0;
  const hasNoSavedQueries = savedQueries.length === 0;
  const activeSavedQueryId = activeTab?.kind === "query" ? activeTab.savedQueryId : null;

  const savedQueriesSidebar = (
    <Sidebar
      footer={sidebarFooter}
      title={t("nav.savedQueries")}
      count={savedQueries.length}
      searchLabel={t("savedQueries.filter")}
      searchValue={savedFilter}
      onSearchChange={setSavedFilter}
      headerAction={
        <span className="ml-auto">
          <IconButton
            icon="plus"
            label={t("workspace.newQuery")}
            tone="muted"
            onClick={() => openQuery()}
          />
        </span>
      }
    >
      {hasSavedQueries ? (
        visibleSavedQueries.map((saved) => (
          <SavedQueryListItem
            key={saved.id}
            query={saved}
            isCurrent={saved.id === activeSavedQueryId}
            onOpen={handleOpenSavedQuery}
            onOpenMenu={handleOpenSavedMenu}
          />
        ))
      ) : (
        <p className="px-2.5 py-2 text-sm text-muted">
          {hasNoSavedQueries ? t("savedQueries.empty") : t("workspace.nothingFound")}
        </p>
      )}
    </Sidebar>
  );

  const sidebar = isSavedOpen ? savedQueriesSidebar : tablesSidebar;

  const crumbs = [connection.name, activeTab ? schema : t("nav.tables")];
  const activeLabel = activeTab?.kind === "table" ? activeTab.table : activeTab?.title;
  if (activeLabel) crumbs.push(activeLabel);

  const activeTableTab = activeTab?.kind === "table" ? activeTab : null;
  const firstTableTab = tabs.find((tab) => tab.kind === "table");
  const activeNav =
    activeTableTab?.view === "structure"
      ? "structure"
      : activeTableTab?.view === "diagram"
        ? "diagram"
        : activeTableTab
          ? "tables"
          : null;

  function handleShowTables() {
    setIsSavedOpen(false);

    if (firstTableTab) {
      selectTab(firstTableTab.id);
      setTableView(firstTableTab.id, "data");
    }
  }

  const onNavigate = {
    home: () => void handleExit(),
    tables: handleShowTables,
    saved: () => setIsSavedOpen(!isSavedOpen),
    structure: activeTableTab ? () => setTableView(activeTableTab.id, "structure") : undefined,
    diagram: activeTableTab ? () => setTableView(activeTableTab.id, "diagram") : undefined,
  };

  return (
    <AppFrame
      crumbs={crumbs}
      activeNav={activeNav}
      highlightedNavs={isSavedOpen ? ["saved"] : []}
      onNavigate={onNavigate}
      topBarActions={
        <Button variant="primary" onClick={() => openQuery()}>
          <Icon name="code" />
          {t("workspace.newQuery")}
        </Button>
      }
    >
      <div className="flex min-h-0 flex-1">
        {sidebar}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <TabBar
            label={t("workspace.openTabs")}
            addLabel={t("workspace.newQuery")}
            onAdd={() => openQuery()}
          >
            {tabs.map((tab) => (
              <TabItem
                key={tab.id}
                title={tab.kind === "table" ? tab.table : tab.title}
                icon={tab.kind === "table" ? "table" : "code"}
                iconTone={tab.kind === "table" ? "warn" : "magenta"}
                isActive={tab.id === activeTabId}
                isDirty={
                  tab.kind === "table" ? dirtyTables.includes(tab.table) : isQueryUnsaved(tab)
                }
                dirtyLabel={tab.kind === "query" ? t("workspace.unsavedChanges") : undefined}
                onSelect={() => selectTab(tab.id)}
                onClose={() => closeTab(tab.id)}
              />
            ))}
          </TabBar>

          {!hasTabs && (
            <EmptyState title={t("workspace.emptyTitle")} message={t("workspace.emptyMessage")}>
              <Button variant="primary" onClick={() => openQuery()}>
                <Icon name="code" />
                {t("workspace.newQuery")}
              </Button>
            </EmptyState>
          )}

          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const wrapperClass = cx("min-h-0 flex-1 flex-col", isActive ? "flex" : "hidden");

            if (tab.kind === "query") {
              return (
                <div key={tab.id} className={wrapperClass}>
                  <QueryView
                    sessionId={sessionId}
                    connectionLabel={connectionLabel}
                    initialSql={tab.sql}
                    tableNames={tableNames}
                    onSqlChange={(sql) => setQuerySql(tab.id, sql)}
                    onSave={() => handleSaveQuery(tab)}
                  />
                </div>
              );
            }

            return (
              <div key={tab.id} className={wrapperClass}>
                <div
                  className={cx("min-h-0 flex-1 flex-col", tab.view === "data" ? "flex" : "hidden")}
                >
                  <TableDataView sessionId={sessionId} table={tab.table} />
                </div>
                {tab.view === "structure" && (
                  <TableStructureView
                    sessionId={sessionId}
                    table={tab.table}
                    onBack={() => setTableView(tab.id, "data")}
                    onOpenDiagram={() => setTableView(tab.id, "diagram")}
                  />
                )}
                {tab.view === "diagram" && (
                  <TableDiagramView
                    sessionId={sessionId}
                    table={tab.table}
                    allTables={tableNames}
                    onBack={() => setTableView(tab.id, "data")}
                  />
                )}
              </div>
            );
          })}

          {savedMenu && (
            <ContextMenu
              title={savedMenu.query.name}
              x={savedMenu.x}
              y={savedMenu.y}
              entries={buildSavedQueryMenuEntries(t)}
              onSelect={handleSavedMenuSelect}
              onClose={() => setSavedMenu(null)}
            />
          )}

          {nameDialog && (
            <QueryNameModal
              title={
                nameDialog.kind === "save" ? t("savedQueries.saveTitle") : t("savedQueries.rename")
              }
              confirmLabel={
                nameDialog.kind === "save" ? t("savedQueries.save") : t("tableAction.rename")
              }
              initialName={
                nameDialog.kind === "save" ? nameDialog.tab.title : nameDialog.query.name
              }
              onConfirm={handleConfirmName}
              onCancel={() => setNameDialog(null)}
            />
          )}

          {menu && (
            <ContextMenu
              title={menu.table}
              x={menu.x}
              y={menu.y}
              entries={
                menu.kind === "view" ? buildViewMenuEntries(t) : buildTableMenuEntries(t, engine)
              }
              onSelect={handleMenuSelect}
              onClose={() => setMenu(null)}
            />
          )}

          {actions.pendingAction && (
            <TableActionModal
              key={`${actions.pendingAction.kind}-${actions.pendingAction.table}`}
              action={actions.pendingAction}
              isActing={actions.isActing}
              onConfirm={(newName) => void actions.confirmAction(newName)}
              onCancel={actions.cancelAction}
            />
          )}
        </div>
      </div>
    </AppFrame>
  );
}
