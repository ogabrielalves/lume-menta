import type { QueryTab } from "@/types/workspace";

const STORAGE_KEY_PREFIX = "lume-menta-queries:";

export type StoredQueries = {
  tabs: QueryTab[];
  activeTabId: string | null;
  queryCounter: number;
};

const EMPTY_QUERIES: StoredQueries = { tabs: [], activeTabId: null, queryCounter: 0 };

function isQueryTab(value: unknown): value is QueryTab {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;

  return (
    candidate.kind === "query" &&
    typeof candidate.id === "string" &&
    typeof candidate.title === "string" &&
    typeof candidate.sql === "string" &&
    (candidate.savedQueryId === undefined ||
      candidate.savedQueryId === null ||
      typeof candidate.savedQueryId === "string")
  );
}

export function readQueries(connectionId: string): StoredQueries {
  try {
    const stored = localStorage.getItem(STORAGE_KEY_PREFIX + connectionId);
    const parsed: unknown = stored ? JSON.parse(stored) : null;
    const isObject = typeof parsed === "object" && parsed !== null;

    if (!isObject) return EMPTY_QUERIES;

    const { tabs, activeTabId, queryCounter } = parsed as Record<string, unknown>;
    const validTabs = Array.isArray(tabs)
      ? tabs.filter(isQueryTab).map((tab) => ({ ...tab, savedQueryId: tab.savedQueryId ?? null }))
      : [];
    const isActiveRestored = validTabs.some((tab) => tab.id === activeTabId);

    return {
      tabs: validTabs,
      activeTabId: isActiveRestored ? (activeTabId as string) : (validTabs[0]?.id ?? null),
      queryCounter: typeof queryCounter === "number" ? queryCounter : validTabs.length,
    };
  } catch {
    return EMPTY_QUERIES;
  }
}

export function writeQueries(connectionId: string, queries: StoredQueries): void {
  const tabs = queries.tabs.filter((tab) => tab.sql.trim().length > 0);
  const isActiveStored = tabs.some((tab) => tab.id === queries.activeTabId);
  const payload: StoredQueries = {
    tabs,
    activeTabId: isActiveStored ? queries.activeTabId : null,
    queryCounter: queries.queryCounter,
  };

  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + connectionId, JSON.stringify(payload));
  } catch {
    return;
  }
}
