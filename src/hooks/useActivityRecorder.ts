import { useCallback } from "react";
import { useActivityStore } from "@/stores/activityStore";
import { useSessionStore } from "@/stores/sessionStore";
import type { ActivityKind } from "@/utils/activity";

type RecordInput = { kind: ActivityKind; subject: string; rows?: number; elapsedMs?: number };

export function useActivityRecorder() {
  const record = useActivityStore((state) => state.record);
  const connection = useSessionStore((state) => state.session?.connection ?? null);

  return useCallback(
    ({ kind, subject, rows = 0, elapsedMs = 0 }: RecordInput) => {
      if (connection === null) return;

      record({
        kind,
        subject,
        rows,
        elapsedMs,
        connectionId: connection.id,
        connectionName: connection.name,
      });
    },
    [record, connection],
  );
}
