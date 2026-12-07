import { beforeEach, describe, expect, it, vi } from "vitest";
import { readQueries, writeQueries } from "./queryTabsStorage";

const tab = (id: string, sql: string) => ({
  id,
  kind: "query" as const,
  title: `Query ${id}`,
  sql,
  savedQueryId: null,
});

describe("queryTabsStorage", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();

    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
  });

  it("returns empty queries when nothing was stored", () => {
    expect(readQueries("a")).toEqual({ tabs: [], activeTabId: null, queryCounter: 0 });
  });

  it("restores written tabs per connection", () => {
    writeQueries("a", { tabs: [tab("1", "SELECT 1")], activeTabId: "1", queryCounter: 3 });

    expect(readQueries("a")).toEqual({
      tabs: [tab("1", "SELECT 1")],
      activeTabId: "1",
      queryCounter: 3,
    });
    expect(readQueries("b").tabs).toEqual([]);
  });

  it("does not store tabs with blank sql", () => {
    writeQueries("a", {
      tabs: [tab("1", "   "), tab("2", "SELECT 2")],
      activeTabId: "1",
      queryCounter: 2,
    });

    const restored = readQueries("a");

    expect(restored.tabs).toEqual([tab("2", "SELECT 2")]);
    expect(restored.activeTabId).toBe("2");
  });

  it("ignores corrupted data", () => {
    localStorage.setItem("lume-menta-queries:a", "{not json");

    expect(readQueries("a").tabs).toEqual([]);
  });
});
