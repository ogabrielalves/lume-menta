import { useCallback } from "react";
import * as schemaService from "@/services/schemaService";
import { DEFAULT_SCHEMA } from "@/utils/constants";
import { useAsyncData } from "./useAsyncData";

export function useWorkspaceTables(sessionId: string) {
  const load = useCallback(() => schemaService.listTables(sessionId, DEFAULT_SCHEMA), [sessionId]);
  const { data, error, isLoading, reload } = useAsyncData(load);

  return { tables: data ?? [], error, isLoading, reload };
}
