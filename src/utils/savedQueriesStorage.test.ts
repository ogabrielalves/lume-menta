import { beforeEach, describe, expect, it, vi } from "vitest";
import { readSavedQueries, writeSavedQueries } from "./savedQueriesStorage";

const query = (id: string) => ({ id, name: `Query ${id}`, sql: "SELECT 1", updatedAt: 10 });

describe("savedQueriesStorage", () => {
  beforeEach(() => {
    const storage = new Map<string, string>();

    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
  });

  it("returns an empty list when nothing was stored", () => {
    expect(readSavedQueries("a")).toEqual([]);
  });

  it("keeps queries separated by connection", () => {
    writeSavedQueries("a", [query("1")]);

    expect(readSavedQueries("a")).toEqual([query("1")]);
    expect(readSavedQueries("b")).toEqual([]);
  });

  it("drops invalid entries and ignores corrupted data", () => {
    localStorage.setItem("lume-menta-saved-queries:a", JSON.stringify([query("1"), { id: 2 }]));
    localStorage.setItem("lume-menta-saved-queries:b", "{not json");

    expect(readSavedQueries("a")).toEqual([query("1")]);
    expect(readSavedQueries("b")).toEqual([]);
  });
});
