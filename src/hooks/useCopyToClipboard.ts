import { useCallback } from "react";
import { getErrorMessage } from "@/services/tauri";
import { useNotifications } from "@/hooks/useNotifications";

export function useCopyToClipboard() {
  const notifications = useNotifications();

  return useCallback(
    async (text: string, successMessage: string) => {
      try {
        await navigator.clipboard.writeText(text);
        notifications.neutral("Copiado", successMessage, { icon: "copy" });
      } catch (error) {
        notifications.error("Não foi possível copiar", getErrorMessage(error));
      }
    },
    [notifications],
  );
}
