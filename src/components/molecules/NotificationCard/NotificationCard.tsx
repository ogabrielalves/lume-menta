import { useTranslation } from "@/hooks/useTranslation";
import { cx } from "@/utils/classNames";
import type { NotificationIcon, NotificationKind } from "@/types/notification";
import { IconButton } from "../../atoms/IconButton";
import { Spinner } from "../../atoms/Spinner";
import { Icon } from "../../particles/Icon";
import type { IconName } from "../../particles/Icon";

export type NotificationCardProps = {
  kind: NotificationKind;
  title: string;
  message: string;
  icon?: NotificationIcon;
  actionLabel?: string;
  durationMs: number;
  isLeaving: boolean;
  onAction?: () => void;
  onDismiss: () => void;
};

const ICON_NAMES: Record<NotificationIcon, IconName> = {
  check: "okCircle",
  plug: "connection",
  unplug: "plug",
  applied: "check",
  alert: "errorCircle",
  warning: "warning",
  info: "info",
  copy: "copy",
};

const DEFAULT_ICONS: Record<NotificationKind, NotificationIcon> = {
  success: "check",
  error: "alert",
  warning: "warning",
  info: "info",
  neutral: "info",
  loading: "info",
};

const TONE_CLASSES: Record<NotificationKind, string> = {
  success: "text-accent-strong",
  error: "text-danger-solid",
  warning: "text-warn",
  info: "text-sky",
  neutral: "text-fg-soft",
  loading: "text-sky",
};

const BORDER_CLASSES: Record<NotificationKind, string> = {
  success: "border-l-accent-strong",
  error: "border-l-danger-solid",
  warning: "border-l-warn",
  info: "border-l-sky",
  neutral: "border-l-line-stronger",
  loading: "border-l-sky",
};

export function NotificationCard({
  kind,
  title,
  message,
  icon,
  actionLabel,
  durationMs,
  isLeaving,
  onAction,
  onDismiss,
}: NotificationCardProps) {
  const { t } = useTranslation();
  const isLoading = kind === "loading";
  const isError = kind === "error";
  const hasAction = actionLabel !== undefined;
  const hasProgressBar = durationMs > 0;
  const iconName = ICON_NAMES[icon ?? DEFAULT_ICONS[kind]];

  function handleAction() {
    onAction?.();
    onDismiss();
  }

  return (
    <div
      className={cx("mb-3", isLeaving ? "animate-toast-out overflow-hidden" : "animate-toast-in")}
    >
      <div
        role={isError ? "alert" : "status"}
        className={cx(
          "relative flex min-h-[54px] items-center gap-3 overflow-hidden rounded-xl border border-l-[3px] border-line-strong bg-raised py-2.5 pr-2 pl-3.5 shadow-toast",
          BORDER_CLASSES[kind],
        )}
      >
        <span className={cx("flex shrink-0 animate-icon-pop items-center", TONE_CLASSES[kind])}>
          {isLoading ? <Spinner size="lg" /> : <Icon name={iconName} size="lg" />}
        </span>

        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="text-[13px] font-semibold">{title}</span>
          <span className="font-mono text-2xs leading-snug wrap-break-word text-muted">
            {message}
          </span>
        </div>

        {hasAction && (
          <button
            type="button"
            onClick={handleAction}
            className={cx(
              "h-7 shrink-0 rounded-md border border-line-strong bg-transparent px-2.5 text-xs font-semibold hover:bg-hover",
              TONE_CLASSES[kind],
            )}
          >
            {actionLabel}
          </button>
        )}

        <span className="shrink-0">
          <IconButton
            icon="close"
            label={t("notification.close")}
            tone="muted"
            onClick={onDismiss}
          />
        </span>

        {hasProgressBar && (
          <span
            className={cx(
              "absolute bottom-0 left-0 h-0.5 bg-current opacity-80",
              TONE_CLASSES[kind],
            )}
            style={{ animation: `shrink ${durationMs}ms linear forwards` }}
          />
        )}
      </div>
    </div>
  );
}
