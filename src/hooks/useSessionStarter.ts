import { useCallback } from "react";
import { useActivityStore } from "@/stores/activityStore";
import { useNavigationStore } from "@/stores/navigationStore";
import { useSavedQueryStore } from "@/stores/savedQueryStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useTabStore } from "@/stores/tabStore";
import type { SavedConnection } from "@/types/generated/SavedConnection";

export function useSessionStarter() {
  const startSession = useSessionStore((state) => state.startSession);
  const loadSavedQueries = useSavedQueryStore((state) => state.load);
  const restoreQueries = useTabStore((state) => state.restoreQueries);
  const goTo = useNavigationStore((state) => state.goTo);
  const record = useActivityStore((state) => state.record);

  return useCallback(
    (sessionId: string, connection: SavedConnection) => {
      restoreQueries(connection.id);
      loadSavedQueries(connection.id);
      record({
        kind: "connect",
        subject: connection.name,
        rows: 0,
        elapsedMs: 0,
        connectionId: connection.id,
        connectionName: connection.name,
      });
      startSession({ id: sessionId, connection });
      goTo({ name: "workspace" });
    },
    [restoreQueries, loadSavedQueries, startSession, goTo, record],
  );
}
