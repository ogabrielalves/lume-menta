import { useCallback, useRef, useState } from "react";
import * as queryService from "@/services/queryService";
import { ApiError, getErrorMessage } from "@/services/tauri";
import type { QueryResult } from "@/types/generated/QueryResult";
import { useActivityRecorder } from "./useActivityRecorder";
import { useNotifications } from "./useNotifications";

export function useQueryRunner(sessionId: string, connectionLabel: string) {
  const notifications = useNotifications();
  const recordActivity = useActivityRecorder();
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const runningQueryId = useRef<string | null>(null);

  const run = useCallback(
    async (sql: string) => {
      const queryId = crypto.randomUUID();
      const notificationId = notifications.loading("Executando consulta…", connectionLabel);
      runningQueryId.current = queryId;
      setIsRunning(true);
      setError(null);

      try {
        const executed = await queryService.executeQuery(sessionId, queryId, sql);
        const hasColumns = executed.columns.length > 0;
        const summary = hasColumns
          ? `${executed.rows.length} ${executed.rows.length === 1 ? "linha" : "linhas"}`
          : `${executed.affectedRows} ${executed.affectedRows === 1 ? "linha afetada" : "linhas afetadas"}`;

        setResult(executed);
        recordActivity({
          kind: "query",
          subject: connectionLabel,
          rows: executed.rows.length,
          elapsedMs: executed.elapsedMs,
        });
        notifications.update(notificationId, {
          kind: "success",
          title: "Consulta concluída",
          message: `${summary} · ${executed.elapsedMs} ms`,
        });
      } catch (caught) {
        const wasCancelled = caught instanceof ApiError && caught.kind === "cancelled";
        setResult(null);
        notifications.dismiss(notificationId);

        if (wasCancelled) {
          setError("Consulta cancelada.");
          notifications.neutral("Consulta cancelada", connectionLabel);
        } else {
          const message = getErrorMessage(caught);
          setError(message);
          notifications.error("Erro na consulta", message);
        }
      } finally {
        runningQueryId.current = null;
        setIsRunning(false);
      }
    },
    [sessionId, connectionLabel, notifications, recordActivity],
  );

  const cancel = useCallback(async () => {
    const queryId = runningQueryId.current;
    const hasRunningQuery = queryId !== null;

    if (hasRunningQuery) {
      await queryService.cancelQuery(queryId);
    }
  }, []);

  return { result, error, isRunning, run, cancel };
}
