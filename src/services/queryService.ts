import type { QueryResult } from "@/types/generated/QueryResult";
import { invokeCommand } from "./tauri";

export function executeQuery(
  sessionId: string,
  queryId: string,
  sql: string,
): Promise<QueryResult> {
  return invokeCommand("execute_query", { sessionId, queryId, sql });
}

export function cancelQuery(queryId: string): Promise<void> {
  return invokeCommand("cancel_query", { queryId });
}
