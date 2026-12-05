import { useCallback } from "react";
import { useActivityStore } from "@/stores/activityStore";
import { useNavigationStore } from "@/stores/navigationStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useTabStore } from "@/stores/tabStore";
import type { SavedConnection } from "@/types/generated/SavedConnection";

export function useSessionStarter() {
  const startSession = useSessionStore((state) => state.startSession);
  const resetTabs = useTabStore((state) => state.reset);
  const goTo = useNavigationStore((state) => state.goTo);
  const record = useActivityStore((state) => state.record);

  return useCallback(
    (sessionId: string, connection: SavedConnection) => {
      resetTabs();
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
    [resetTabs, startSession, goTo, record],
  );
}
