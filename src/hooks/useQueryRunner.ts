import { useCallback, useRef, useState } from "react";
import * as queryService from "@/services/queryService";
import { ApiError, getErrorMessage } from "@/services/tauri";
import type { QueryResult } from "@/types/generated/QueryResult";
import { useActivityRecorder } from "./useActivityRecorder";
import { useNotifications } from "./useNotifications";
import { useTranslation } from "./useTranslation";

export function useQueryRunner(sessionId: string, connectionLabel: string) {
  const notifications = useNotifications();
  const { t } = useTranslation();
  const recordActivity = useActivityRecorder();
  const [result, setResult] = useState<QueryResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const runningQueryId = useRef<string | null>(null);

  const run = useCallback(
    async (sql: string) => {
      const queryId = crypto.randomUUID();
      const notificationId = notifications.loading(t("query.running"), connectionLabel);
      runningQueryId.current = queryId;
      setIsRunning(true);
      setError(null);

      try {
        const executed = await queryService.executeQuery(sessionId, queryId, sql);
        const hasColumns = executed.columns.length > 0;
        const isSingleRow = executed.rows.length === 1;
        const isSingleAffected = executed.affectedRows === 1;
        const rowsSummary = isSingleRow
          ? t("selection.rowOne", { count: executed.rows.length })
          : t("selection.rowOther", { count: executed.rows.length });
        const affectedSummary = isSingleAffected
          ? t("query.affectedOne", { count: executed.affectedRows })
          : t("query.affectedOther", { count: executed.affectedRows });
        const summary = hasColumns ? rowsSummary : affectedSummary;

        setResult(executed);
        recordActivity({
          kind: "query",
          subject: connectionLabel,
          rows: executed.rows.length,
          elapsedMs: executed.elapsedMs,
        });
        notifications.update(notificationId, {
          kind: "success",
          title: t("query.done"),
          message: `${summary} · ${executed.elapsedMs} ms`,
        });
      } catch (caught) {
        const wasCancelled = caught instanceof ApiError && caught.kind === "cancelled";
        setResult(null);
        notifications.dismiss(notificationId);

        if (wasCancelled) {
          setError(t("query.cancelledMessage"));
          notifications.neutral(t("query.cancelled"), connectionLabel);
        } else {
          const message = getErrorMessage(caught);
          setError(message);
          notifications.error(t("query.error"), message);
        }
      } finally {
        runningQueryId.current = null;
        setIsRunning(false);
      }
    },
    [sessionId, connectionLabel, notifications, recordActivity, t],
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
