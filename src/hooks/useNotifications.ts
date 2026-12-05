import { useMemo } from "react";
import { useNotificationStore } from "@/stores/notificationStore";
import type { NotificationInput } from "@/types/notification";

type Extras = Pick<NotificationInput, "icon" | "actionLabel" | "onAction" | "durationMs">;

export function useNotifications() {
  const notify = useNotificationStore((state) => state.notify);
  const update = useNotificationStore((state) => state.update);
  const dismiss = useNotificationStore((state) => state.dismiss);

  return useMemo(
    () => ({
      success: (title: string, message: string, extras?: Extras) =>
        notify({ kind: "success", title, message, ...extras }),
      error: (title: string, message: string, extras?: Extras) =>
        notify({ kind: "error", title, message, ...extras }),
      warning: (title: string, message: string, extras?: Extras) =>
        notify({ kind: "warning", title, message, ...extras }),
      info: (title: string, message: string, extras?: Extras) =>
        notify({ kind: "info", title, message, ...extras }),
      neutral: (title: string, message: string, extras?: Extras) =>
        notify({ kind: "neutral", title, message, ...extras }),
      loading: (title: string, message: string) => notify({ kind: "loading", title, message }),
      update,
      dismiss,
    }),
    [notify, update, dismiss],
  );
}
