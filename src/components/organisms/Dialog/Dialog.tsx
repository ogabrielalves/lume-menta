import { useTranslation } from "@/hooks/useTranslation";
import type { ReactNode } from "react";
import { useEscapeKey } from "@/hooks/useEscapeKey";
import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";

export type DialogStep = { current: number; total: number };

export type DialogProps = {
  eyebrow: string;
  title: string;
  description: string;
  step: DialogStep | null;
  onClose: () => void;
  footer: ReactNode;
  children: ReactNode;
};

type StepBarsProps = {
  step: DialogStep;
};

function StepBars({ step }: StepBarsProps) {
  return (
    <span aria-hidden="true" className="flex gap-1">
      {Array.from({ length: step.total }, (_, index) => {
        const isReached = index < step.current;

        return (
          <span
            key={index}
            className={cx(
              "h-[3px] w-[26px] rounded-[2px]",
              isReached ? "bg-accent" : "bg-line-strong",
            )}
          />
        );
      })}
    </span>
  );
}

export function Dialog({
  eyebrow,
  title,
  description,
  step,
  onClose,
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
      className="fixed inset-0 z-50 flex animate-fade-in items-center justify-center rounded-window bg-scrim p-6 backdrop-blur-sm"
      onMouseDown={(event) => handleBackdropMouseDown(event.target, event.currentTarget)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex max-h-full w-full max-w-[1120px] animate-pop flex-col overflow-hidden rounded-window border border-dialog-line bg-dialog shadow-dialog backdrop-blur-xl"
      >
        <header className="flex shrink-0 items-start gap-4 border-b border-line px-[30px] pt-[26px] pb-[22px]">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex items-center gap-3.5">
              <span className="font-mono text-2xs font-medium tracking-caps text-dim uppercase">
                {eyebrow}
              </span>
              {step && <StepBars step={step} />}
            </span>
            <h1 className="mt-3 mb-1.5 text-[26px] leading-tight font-bold tracking-[-0.025em]">
              {title}
            </h1>
            <p className="text-sm text-muted">{description}</p>
          </div>
          <button
            type="button"
            aria-label={t("common.close")}
            title={t("common.close")}
            onClick={onClose}
            className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-line bg-card text-muted shadow-card hover:bg-hover hover:text-fg"
          >
            <Icon name="close" />
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-auto">{children}</div>
        <footer className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-line bg-panel px-[30px] py-[18px]">
          {footer}
        </footer>
      </div>
    </div>
  );
}
