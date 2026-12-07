import { useCallback } from "react";
import * as schemaService from "@/services/schemaService";
import { useAsyncData } from "./useAsyncData";
import { useSqlContext } from "./useSqlContext";

export function useWorkspaceTables(sessionId: string) {
  const { schema } = useSqlContext();
  const load = useCallback(() => schemaService.listObjects(sessionId, schema), [sessionId, schema]);
  const { data, error, isLoading, reload } = useAsyncData(load);

  return { objects: data ?? [], error, isLoading, reload };
}
