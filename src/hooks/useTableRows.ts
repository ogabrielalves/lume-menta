import { useCallback, useEffect, useRef, useState } from "react";
import * as schemaService from "@/services/schemaService";
import { getErrorMessage } from "@/services/tauri";
import type { Column } from "@/types/generated/Column";
import type { TableFilter } from "@/types/generated/TableFilter";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { DEFAULT_SCHEMA, PAGE_SIZE } from "@/utils/constants";

export function useTableRows(sessionId: string, table: string) {
  const [columns, setColumns] = useState<Column[]>([]);
  const [rows, setRows] = useState<JsonValue[][]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalRows, setTotalRows] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TableFilter | null>(null);
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const requestCount = useRef(0);
  const countRequestCount = useRef(0);

  const fetchPage = useCallback(
    async (nextFilter: TableFilter | null, nextPage: number) => {
      const requestId = ++requestCount.current;
      setIsLoading(true);
      setError(null);

      try {
        const result = await schemaService.fetchTableRows(
          sessionId,
          DEFAULT_SCHEMA,
          table,
          nextFilter,
          PAGE_SIZE,
          nextPage * PAGE_SIZE,
        );
        const isOutdated = requestId !== requestCount.current;

        if (isOutdated) return;

        setColumns(result.columns);
        setRows(result.rows);
        setPage(nextPage);
        setHasMore(result.hasMore);
        setLoadedAt(Date.now());
      } catch (caught) {
        const isCurrent = requestId === requestCount.current;
        if (isCurrent) setError(getErrorMessage(caught));
      } finally {
        const isCurrent = requestId === requestCount.current;
        if (isCurrent) setIsLoading(false);
      }
    },
    [sessionId, table],
  );

  const countRows = useCallback(
    async (nextFilter: TableFilter | null): Promise<number | null> => {
      const requestId = ++countRequestCount.current;

      try {
        const total = await schemaService.countTableRows(
          sessionId,
          DEFAULT_SCHEMA,
          table,
          nextFilter,
        );
        const isCurrent = requestId === countRequestCount.current;

        if (isCurrent) setTotalRows(total);

        return total;
      } catch {
        return null;
      }
    },
    [sessionId, table],
  );

  useEffect(() => {
    setFilter(null);
    setTotalRows(null);
    void fetchPage(null, 0);
    void countRows(null);
  }, [fetchPage, countRows]);

  const applyFilter = useCallback(
    (nextFilter: TableFilter | null) => {
      setFilter(nextFilter);
      setTotalRows(null);
      void fetchPage(nextFilter, 0);
      void countRows(nextFilter);
    },
    [fetchPage, countRows],
  );

  const reload = useCallback(async () => {
    void countRows(filter);
    await fetchPage(filter, page);
  }, [fetchPage, countRows, filter, page]);

  const goToPage = useCallback(
    (nextPage: number) => fetchPage(filter, nextPage),
    [fetchPage, filter],
  );

  const goToLastPage = useCallback(async () => {
    const total = totalRows ?? (await countRows(filter));
    const hasTotal = total !== null;

    if (!hasTotal) return;

    const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);
    await fetchPage(filter, lastPage);
  }, [totalRows, countRows, fetchPage, filter]);

  return {
    columns,
    rows,
    page,
    hasMore,
    totalRows,
    isLoading,
    error,
    loadedAt,
    applyFilter,
    reload,
    goToPage,
    goToLastPage,
  };
}
