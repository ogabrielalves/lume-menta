import { create } from "zustand";
import { readQueries, writeQueries } from "@/utils/queryTabsStorage";
import type { TableFilter } from "@/types/generated/TableFilter";
import type { TableView, WorkspaceTab } from "@/types/workspace";

type PendingTableFilter = { table: string; filter: TableFilter };

type TabState = {
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  queryCounter: number;
  connectionId: string | null;
  dirtyTables: string[];
  pendingTableFilter: PendingTableFilter | null;
  openTable: (table: string, view?: TableView) => void;
  openTableWithFilter: (table: string, filter: TableFilter) => void;
  clearPendingTableFilter: () => void;
  openQuery: (sql?: string, savedQueryId?: string | null, title?: string) => void;
  markQuerySaved: (id: string, savedQueryId: string, title?: string) => void;
  renameSavedQueryTabs: (savedQueryId: string, title: string) => void;
  setQuerySql: (id: string, sql: string) => void;
  selectTab: (id: string) => void;
  closeTab: (id: string) => void;
  setTableView: (id: string, view: TableView) => void;
  renameTable: (from: string, to: string) => void;
  removeTable: (table: string) => void;
  closeTableTabs: () => void;
  setTableDirty: (table: string, isDirty: boolean) => void;
  restoreQueries: (connectionId: string) => void;
};

export const useTabStore = create<TabState>()((set, get) => ({
  tabs: [],
  activeTabId: null,
  queryCounter: 0,
  connectionId: null,
  dirtyTables: [],
  pendingTableFilter: null,

  openTableWithFilter: (table, filter) => {
    get().openTable(table, "data");
    set({ pendingTableFilter: { table, filter } });
  },

  clearPendingTableFilter: () => set({ pendingTableFilter: null }),

  openTable: (table, view = "data") => {
    const { tabs } = get();
    const existing = tabs.find((tab) => tab.kind === "table" && tab.table === table);

    if (existing) {
      set({
        tabs: tabs.map((tab) => (tab.id === existing.id ? { ...tab, view } : tab)),
        activeTabId: existing.id,
      });
      return;
    }

    const created: WorkspaceTab = { id: crypto.randomUUID(), kind: "table", table, view };
    set({ tabs: [...tabs, created], activeTabId: created.id });
  },

  openQuery: (sql = "", savedQueryId = null, title) => {
    const { tabs } = get();
    const alreadyOpen = savedQueryId
      ? tabs.find((tab) => tab.kind === "query" && tab.savedQueryId === savedQueryId)
      : undefined;

    if (alreadyOpen) {
      set({ activeTabId: alreadyOpen.id });
      return;
    }

    const queryCounter = get().queryCounter + 1;
    const created: WorkspaceTab = {
      id: crypto.randomUUID(),
      kind: "query",
      title: title ?? `Query #${queryCounter}`,
      sql,
      savedQueryId,
    };
    set({ tabs: [...get().tabs, created], activeTabId: created.id, queryCounter });
  },

  setQuerySql: (id, sql) =>
    set({
      tabs: get().tabs.map((tab) =>
        tab.id === id && tab.kind === "query" ? { ...tab, sql } : tab,
      ),
    }),

  markQuerySaved: (id, savedQueryId, title) =>
    set({
      tabs: get().tabs.map((tab) =>
        tab.id === id && tab.kind === "query"
          ? { ...tab, savedQueryId, title: title ?? tab.title }
          : tab,
      ),
    }),

  renameSavedQueryTabs: (savedQueryId, title) =>
    set({
      tabs: get().tabs.map((tab) =>
        tab.kind === "query" && tab.savedQueryId === savedQueryId ? { ...tab, title } : tab,
      ),
    }),

  selectTab: (id) => set({ activeTabId: id }),

  closeTab: (id) => {
    const { tabs, activeTabId } = get();
    const closedIndex = tabs.findIndex((tab) => tab.id === id);
    const remaining = tabs.filter((tab) => tab.id !== id);
    const wasActive = activeTabId === id;
    const neighbor = remaining[Math.max(0, closedIndex - 1)];

    set({ tabs: remaining, activeTabId: wasActive ? (neighbor?.id ?? null) : activeTabId });
  },

  setTableView: (id, view) =>
    set({
      tabs: get().tabs.map((tab) =>
        tab.id === id && tab.kind === "table" ? { ...tab, view } : tab,
      ),
    }),

  renameTable: (from, to) =>
    set({
      tabs: get().tabs.map((tab) =>
        tab.kind === "table" && tab.table === from ? { ...tab, table: to } : tab,
      ),
    }),

  removeTable: (table) => {
    const { tabs, activeTabId } = get();
    const remaining = tabs.filter((tab) => !(tab.kind === "table" && tab.table === table));
    const isActiveStillOpen = remaining.some((tab) => tab.id === activeTabId);

    set({
      tabs: remaining,
      activeTabId: isActiveStillOpen ? activeTabId : (remaining[0]?.id ?? null),
    });
  },

  closeTableTabs: () => {
    const { tabs, activeTabId } = get();
    const remaining = tabs.filter((tab) => tab.kind === "query");
    const isActiveStillOpen = remaining.some((tab) => tab.id === activeTabId);

    set({
      tabs: remaining,
      activeTabId: isActiveStillOpen ? activeTabId : (remaining[0]?.id ?? null),
      pendingTableFilter: null,
    });
  },

  setTableDirty: (table, isDirty) => {
    const { dirtyTables } = get();
    const wasDirty = dirtyTables.includes(table);

    if (isDirty === wasDirty) return;

    set({
      dirtyTables: isDirty ? [...dirtyTables, table] : dirtyTables.filter((item) => item !== table),
    });
  },

  restoreQueries: (connectionId) => {
    const { tabs, activeTabId, queryCounter } = readQueries(connectionId);

    set({ tabs, activeTabId, queryCounter, connectionId, dirtyTables: [] });
  },
}));

useTabStore.subscribe((state, previous) => {
  const { connectionId, tabs, activeTabId, queryCounter } = state;
  const hasChanged =
    tabs !== previous.tabs ||
    activeTabId !== previous.activeTabId ||
    queryCounter !== previous.queryCounter;
  const isSameConnection = connectionId === previous.connectionId;
  const shouldSave = connectionId !== null && hasChanged && isSameConnection;

  if (!shouldSave) return;

  writeQueries(connectionId, {
    tabs: tabs.filter((tab) => tab.kind === "query"),
    activeTabId,
    queryCounter,
  });
});
