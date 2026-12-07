import { create } from "zustand";
import { readSavedQueries, writeSavedQueries } from "@/utils/savedQueriesStorage";
import type { SavedQuery } from "@/utils/savedQueriesStorage";

type SavedQueryState = {
  connectionId: string | null;
  queries: SavedQuery[];
  load: (connectionId: string) => void;
  save: (id: string | null, name: string, sql: string) => string;
  rename: (id: string, name: string) => void;
  remove: (id: string) => void;
};

export const useSavedQueryStore = create<SavedQueryState>()((set, get) => {
  function commit(queries: SavedQuery[]) {
    const { connectionId } = get();

    if (connectionId) writeSavedQueries(connectionId, queries);

    set({ queries });
  }

  return {
    connectionId: null,
    queries: [],

    load: (connectionId) => set({ connectionId, queries: readSavedQueries(connectionId) }),

    save: (id, name, sql) => {
      const { queries } = get();
      const existing = queries.find((query) => query.id === id);
      const savedId = existing?.id ?? crypto.randomUUID();
      const saved: SavedQuery = { id: savedId, name, sql, updatedAt: Date.now() };
      const others = queries.filter((query) => query.id !== savedId);

      commit([saved, ...others]);

      return savedId;
    },

    rename: (id, name) =>
      commit(get().queries.map((query) => (query.id === id ? { ...query, name } : query))),

    remove: (id) => commit(get().queries.filter((query) => query.id !== id)),
  };
});
