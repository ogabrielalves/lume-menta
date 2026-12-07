import { useTranslation } from "@/hooks/useTranslation";
import type { ReactNode } from "react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { cx } from "@/utils/classNames";
import { IconButton } from "../../atoms/IconButton";

export type DialogWidth = "md" | "lg";

export type DialogProps = {
  eyebrow: string;
  title: string;
  description: string;
  width: DialogWidth;
  onClose: () => void;
  headerExtra?: ReactNode;
  footer: ReactNode;
  children: ReactNode;
};

const WIDTH_CLASSES: Record<DialogWidth, string> = {
  md: "max-w-[940px]",
  lg: "max-w-[1180px]",
};

export function Dialog({
  eyebrow,
  title,
  description,
  width,
  onClose,
  headerExtra,
  footer,
  children,
}: DialogProps) {
  const { t } = useTranslation();
  useEscapeKey(onClose);

  function handleBackdropMouseDown(target: EventTarget, currentTarget: EventTarget) {
    const isBackdropClick = target === currentTarget;

    if (isBackdropClick) onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center bg-scrim p-6 backdrop-blur-[3px]"
      onMouseDown={(event) => handleBackdropMouseDown(event.target, event.currentTarget)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cx(
          "flex max-h-full w-full animate-pop flex-col overflow-hidden rounded-xl border border-line-strong bg-panel shadow-lift",
          WIDTH_CLASSES[width],
        )}
      >
        <header className="flex shrink-0 items-start gap-4 border-b border-line px-6 pt-[18px] pb-4">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="flex items-center gap-1.5 text-3xs font-semibold tracking-caps text-accent-strong uppercase">
              <span className="size-1 bg-accent-strong" />
              {eyebrow}
            </span>
            <h1 className="text-[22px] leading-tight font-bold tracking-tighter">{title}</h1>
            <p className="text-[13px] text-muted">{description}</p>
          </div>
          {headerExtra}
          <IconButton icon="close" label={t("common.close")} tone="muted" onClick={onClose} />
        </header>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        <footer className="flex shrink-0 flex-wrap items-center gap-3 border-t border-line bg-panel px-6 py-3.5">
          {footer}
        </footer>
      </div>
    </div>
  );
}
