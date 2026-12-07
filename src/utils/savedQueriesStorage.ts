const STORAGE_KEY_PREFIX = "lume-menta-saved-queries:";

export type SavedQuery = {
  id: string;
  name: string;
  sql: string;
  updatedAt: number;
};

function isSavedQuery(value: unknown): value is SavedQuery {
  if (typeof value !== "object" || value === null) return false;

  const candidate = value as Record<string, unknown>;

  return (
    typeof candidate.id === "string" &&
    typeof candidate.name === "string" &&
    typeof candidate.sql === "string" &&
    typeof candidate.updatedAt === "number"
  );
}

export function readSavedQueries(connectionId: string): SavedQuery[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY_PREFIX + connectionId);
    const parsed: unknown = stored ? JSON.parse(stored) : [];

    return Array.isArray(parsed) ? parsed.filter(isSavedQuery) : [];
  } catch {
    return [];
  }
}

export function writeSavedQueries(connectionId: string, queries: SavedQuery[]): void {
  try {
    localStorage.setItem(STORAGE_KEY_PREFIX + connectionId, JSON.stringify(queries));
  } catch {
    return;
  }
}
