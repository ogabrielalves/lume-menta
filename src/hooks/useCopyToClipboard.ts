import { useCallback } from "react";
import { getErrorMessage } from "@/services/tauri";
import { useNotifications } from "@/hooks/useNotifications";
import { useTranslation } from "@/hooks/useTranslation";

export function useCopyToClipboard() {
  const notifications = useNotifications();
  const { t } = useTranslation();

  return useCallback(
    async (text: string, successMessage: string) => {
      try {
        await navigator.clipboard.writeText(text);
        notifications.neutral(t("clipboard.copied"), successMessage, { icon: "copy" });
      } catch (error) {
        notifications.error(t("clipboard.failed"), getErrorMessage(error));
      }
    },
    [notifications, t],
  );
}
