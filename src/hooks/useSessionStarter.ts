import { useCallback } from "react";
import { useNavigationStore } from "@/stores/navigationStore";
import { useSessionStore } from "@/stores/sessionStore";
import { useTabStore } from "@/stores/tabStore";
import type { SavedConnection } from "@/types/generated/SavedConnection";

export function useSessionStarter() {
  const startSession = useSessionStore((state) => state.startSession);
  const resetTabs = useTabStore((state) => state.reset);
  const goTo = useNavigationStore((state) => state.goTo);

  return useCallback(
    (sessionId: string, connection: SavedConnection) => {
      resetTabs();
      startSession({ id: sessionId, connection });
      goTo({ name: "workspace" });
    },
    [resetTabs, startSession, goTo],
  );
}
