import { useCallback, useEffect, useRef, useState } from "react";
import * as schemaService from "@/services/schemaService";
import { getErrorMessage } from "@/services/tauri";
import { useActivityRecorder } from "./useActivityRecorder";
import type { Column } from "@/types/generated/Column";
import type { TableFilter } from "@/types/generated/TableFilter";
import type { TableSort } from "@/types/generated/TableSort";
import { getNextSort } from "@/utils/tableSort";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { PAGE_SIZE } from "@/utils/constants";
import { useSqlContext } from "./useSqlContext";

export function useTableRows(sessionId: string, table: string) {
  const { schema } = useSqlContext();
  const [columns, setColumns] = useState<Column[]>([]);
  const [rows, setRows] = useState<JsonValue[][]>([]);
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [totalRows, setTotalRows] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<TableFilter | null>(null);
  const [sort, setSort] = useState<TableSort | null>(null);
  const [loadedAt, setLoadedAt] = useState(() => Date.now());
  const recordActivity = useActivityRecorder();
  const requestCount = useRef(0);
  const countRequestCount = useRef(0);

  const fetchPage = useCallback(
    async (nextFilter: TableFilter | null, nextSort: TableSort | null, nextPage: number) => {
      const requestId = ++requestCount.current;
      setIsLoading(true);
      setError(null);

      try {
        const result = await schemaService.fetchTableRows(
          sessionId,
          schema,
          table,
          nextFilter,
          nextSort,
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
        recordActivity({
          kind: "read",
          subject: table,
          rows: result.rows.length,
          elapsedMs: result.elapsedMs,
        });
      } catch (caught) {
        const isCurrent = requestId === requestCount.current;
        if (isCurrent) setError(getErrorMessage(caught));
      } finally {
        const isCurrent = requestId === requestCount.current;
        if (isCurrent) setIsLoading(false);
      }
    },
    [sessionId, schema, table, recordActivity],
  );

  const countRows = useCallback(
    async (nextFilter: TableFilter | null): Promise<number | null> => {
      const requestId = ++countRequestCount.current;

      try {
        const total = await schemaService.countTableRows(sessionId, schema, table, nextFilter);
        const isCurrent = requestId === countRequestCount.current;

        if (isCurrent) setTotalRows(total);

        return total;
      } catch {
        return null;
      }
    },
    [sessionId, schema, table],
  );

  useEffect(() => {
    setFilter(null);
    setSort(null);
    setTotalRows(null);
    void fetchPage(null, null, 0);
    void countRows(null);
  }, [fetchPage, countRows]);

  const applyFilter = useCallback(
    (nextFilter: TableFilter | null) => {
      setFilter(nextFilter);
      setTotalRows(null);
      void fetchPage(nextFilter, sort, 0);
      void countRows(nextFilter);
    },
    [fetchPage, countRows, sort],
  );

  const toggleSort = useCallback(
    (column: string) => {
      const nextSort = getNextSort(sort, column);

      setSort(nextSort);
      void fetchPage(filter, nextSort, 0);
    },
    [fetchPage, filter, sort],
  );

  const reload = useCallback(async () => {
    void countRows(filter);
    await fetchPage(filter, sort, page);
  }, [fetchPage, countRows, filter, sort, page]);

  const goToPage = useCallback(
    (nextPage: number) => fetchPage(filter, sort, nextPage),
    [fetchPage, filter, sort],
  );

  const goToLastPage = useCallback(async () => {
    const total = totalRows ?? (await countRows(filter));
    const hasTotal = total !== null;

    if (!hasTotal) return;

    const lastPage = Math.max(0, Math.ceil(total / PAGE_SIZE) - 1);
    await fetchPage(filter, sort, lastPage);
  }, [totalRows, countRows, fetchPage, filter, sort]);

  return {
    columns,
    rows,
    page,
    hasMore,
    totalRows,
    isLoading,
    error,
    loadedAt,
    sort,
    toggleSort,
    applyFilter,
    reload,
    goToPage,
    goToLastPage,
  };
}
