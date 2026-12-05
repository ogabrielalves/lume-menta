import { create } from "zustand";
import type { TableView, WorkspaceTab } from "@/types/workspace";

type TabState = {
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  queryCounter: number;
  dirtyTables: string[];
  openTable: (table: string, view?: TableView) => void;
  openQuery: (sql?: string) => void;
  selectTab: (id: string) => void;
  closeTab: (id: string) => void;
  setTableView: (id: string, view: TableView) => void;
  renameTable: (from: string, to: string) => void;
  removeTable: (table: string) => void;
  setTableDirty: (table: string, isDirty: boolean) => void;
  reset: () => void;
};

export const useTabStore = create<TabState>()((set, get) => ({
  tabs: [],
  activeTabId: null,
  queryCounter: 0,
  dirtyTables: [],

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

  openQuery: (sql = "") => {
    const queryCounter = get().queryCounter + 1;
    const created: WorkspaceTab = {
      id: crypto.randomUUID(),
      kind: "query",
      title: `Query #${queryCounter}`,
      initialSql: sql,
    };
    set({ tabs: [...get().tabs, created], activeTabId: created.id, queryCounter });
  },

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

  setTableDirty: (table, isDirty) => {
    const { dirtyTables } = get();
    const wasDirty = dirtyTables.includes(table);

    if (isDirty === wasDirty) return;

    set({
      dirtyTables: isDirty ? [...dirtyTables, table] : dirtyTables.filter((item) => item !== table),
    });
  },

  reset: () => set({ tabs: [], activeTabId: null, queryCounter: 0, dirtyTables: [] }),
}));
