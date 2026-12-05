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
import { useWorkspaceTables } from "@/hooks/useWorkspaceTables";
import * as connectionService from "@/services/connectionService";
import { useNavigationStore } from "@/stores/navigationStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useTabStore } from "@/stores/tabStore";
import { cx } from "@/utils/classNames";
import { QueryView } from "./QueryView";
import { TableActionModal } from "./TableActionModal";
import { TableDataView } from "./TableDataView";
import { TableDiagramView } from "./TableDiagramView";
import { TableListItem } from "./TableListItem";
import { TableStructureView } from "./TableStructureView";
import { TABLE_MENU_ENTRIES } from "./tableMenu";
import type { TableMenuAction } from "./tableMenu";
import { useTableActions } from "./useTableActions";

type MenuState = { table: string; x: number; y: number };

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
    setTableView,
  } = useTabStore();
  const notifications = useNotifications();
  const [filter, setFilter] = useState("");
  const [hiddenTables, setHiddenTables] = useState<Set<string>>(new Set());
  const [menu, setMenu] = useState<MenuState | null>(null);

  const sessionId = session?.id ?? "";
  const { tables, error, isLoading, reload } = useWorkspaceTables(sessionId);
  const actions = useTableActions(sessionId, reload, (table) =>
    setHiddenTables((previous) => new Set(previous).add(table)),
  );

  const visibleTables = useMemo(() => {
    const query = filter.trim().toLowerCase();
    return tables.filter(
      (table) => !hiddenTables.has(table) && table.toLowerCase().includes(query),
    );
  }, [tables, filter, hiddenTables]);

  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const currentTable = activeTab?.kind === "table" ? activeTab.table : null;

  const isMissingSession = session === null;

  if (isMissingSession) {
    return <EmptyState message="Nenhuma conexão aberta." />;
  }

  const { connection } = session;
  const connectionLabel = `${connection.name} · ${connection.database}`;
  const hasTabs = tabs.length > 0;
  const hasHiddenTables = hiddenTables.size > 0;
  const hasNoTables = tables.length === 0;
  const hasNoMatches = !hasNoTables && visibleTables.length === 0;
  const hiddenLabel = `${hiddenTables.size} oculta${hiddenTables.size > 1 ? "s" : ""}`;

  async function handleExit() {
    const sessionToClose = sessionId;
    notifications.neutral("Desconectado", `A conexão com ${connection.name} foi encerrada.`, {
      icon: "unplug",
    });
    endSession();
    goTo({ name: "connections" });
    await connectionService.closeConnection(sessionToClose).catch(() => undefined);
  }

  function handleOpenMenu(event: MouseEvent, table: string) {
    event.preventDefault();
    setMenu({ table, x: event.clientX, y: event.clientY });
  }

  function handleMenuSelect(id: string) {
    const table = menu?.table;
    setMenu(null);

    if (table) void actions.handleMenuSelect(id as TableMenuAction, table);
  }

  function renderTableList() {
    if (isLoading)
      return (
        <div className="p-3 text-muted">
          <Spinner />
        </div>
      );
    if (error) return <ErrorMessage message={error} />;
    if (hasNoTables) {
      return <p className="px-2.5 py-2 text-sm text-muted">Nenhuma tabela no schema public.</p>;
    }
    if (hasNoMatches) return <p className="px-2.5 py-2 text-sm text-muted">Nada encontrado.</p>;

    return visibleTables.map((table) => (
      <TableListItem
        key={table}
        sessionId={sessionId}
        name={table}
        isCurrent={table === currentTable}
        onOpen={(name) => openTable(name)}
        onOpenMenu={handleOpenMenu}
      />
    ));
  }

  const sidebar = (
    <Sidebar
      footer={
        <div className="flex h-10 shrink-0 items-center gap-2 border-t border-line px-4">
          <ColorDot color={connection.color} />
          <span className="min-w-0 flex-1 truncate font-mono text-2xs text-muted">
            {connection.name}
          </span>
          {connection.isReadOnly && (
            <Badge variant="warn" isUppercase>
              Leitura
            </Badge>
          )}
          <span className="size-1.5 rounded-full bg-accent-strong" />
        </div>
      }
      title={`Tabelas · public`}
      count={tables.length}
      searchLabel="Filtrar tabelas"
      searchValue={filter}
      onSearchChange={setFilter}
      headerAction={
        hasHiddenTables ? (
          <button
            type="button"
            onClick={() => setHiddenTables(new Set())}
            className="ml-auto border-0 bg-transparent text-xs text-muted underline"
          >
            {hiddenLabel}
          </button>
        ) : null
      }
    >
      {renderTableList()}
    </Sidebar>
  );

  const crumbs = [connection.name, activeTab ? "public" : "Tabelas"];
  const activeLabel = activeTab?.kind === "table" ? activeTab.table : activeTab?.title;
  if (activeLabel) crumbs.push(activeLabel);

  const activeTableTab = activeTab?.kind === "table" ? activeTab : null;
  const firstTableTab = tabs.find((tab) => tab.kind === "table");
  const firstQueryTab = tabs.find((tab) => tab.kind === "query");
  const activeNav =
    activeTab?.kind === "query"
      ? "queries"
      : activeTableTab?.view === "structure"
        ? "structure"
        : activeTableTab?.view === "diagram"
          ? "diagram"
          : activeTableTab
            ? "tables"
            : null;

  function handleShowTables() {
    if (firstTableTab) {
      selectTab(firstTableTab.id);
      setTableView(firstTableTab.id, "data");
    }
  }

  function handleShowQueries() {
    if (firstQueryTab) selectTab(firstQueryTab.id);
    else openQuery();
  }

  const onNavigate = {
    home: () => void handleExit(),
    tables: firstTableTab ? handleShowTables : undefined,
    queries: handleShowQueries,
    structure: activeTableTab ? () => setTableView(activeTableTab.id, "structure") : undefined,
    diagram: activeTableTab ? () => setTableView(activeTableTab.id, "diagram") : undefined,
  };

  return (
    <AppFrame
      crumbs={crumbs}
      activeNav={activeNav}
      onNavigate={onNavigate}
      topBarActions={
        <>
          <IconButton icon="refresh" label="Atualizar tabelas" onClick={reload} />
          <Button variant="primary" onClick={() => openQuery()}>
            <Icon name="code" />
            Nova consulta
          </Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1">
        {sidebar}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <TabBar label="Abas abertas" addLabel="Nova consulta" onAdd={() => openQuery()}>
            {tabs.map((tab) => (
              <TabItem
                key={tab.id}
                title={tab.kind === "table" ? tab.table : tab.title}
                icon={tab.kind === "table" ? "table" : "code"}
                isActive={tab.id === activeTabId}
                isDirty={tab.kind === "table" && dirtyTables.includes(tab.table)}
                onSelect={() => selectTab(tab.id)}
                onClose={() => closeTab(tab.id)}
              />
            ))}
          </TabBar>

          {!hasTabs && (
            <EmptyState
              title="Escolha uma tabela"
              message="Abra uma tabela na barra lateral para ver os dados, ou comece uma nova consulta SQL."
            >
              <Button variant="primary" onClick={() => openQuery()}>
                <Icon name="code" />
                Nova consulta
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
                    initialSql={tab.initialSql}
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
                    allTables={tables}
                    onBack={() => setTableView(tab.id, "data")}
                  />
                )}
              </div>
            );
          })}

          {menu && (
            <ContextMenu
              title={menu.table}
              x={menu.x}
              y={menu.y}
              entries={TABLE_MENU_ENTRIES}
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
