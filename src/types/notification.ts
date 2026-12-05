export type NotificationKind = "success" | "error" | "warning" | "info" | "neutral" | "loading";

export type NotificationIcon =
  "check" | "plug" | "unplug" | "applied" | "alert" | "warning" | "info" | "copy";

export type NotificationInput = {
  kind: NotificationKind;
  title: string;
  message: string;
  icon?: NotificationIcon;
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
};

export type NotificationItem = NotificationInput & {
  id: number;
  isLeaving: boolean;
  durationMs: number;
};
