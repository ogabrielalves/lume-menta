import { Icon } from "@/components/particles/Icon";
import { useTranslation } from "@/hooks/useTranslation";
import { cx } from "@/utils/classNames";
import type { Step, StepId } from "./steps";

type StepNavProps = {
  steps: Step[];
  currentId: StepId;
  onSelect: (id: StepId) => void;
};

export function StepNav({ steps, currentId, onSelect }: StepNavProps) {
  const { t } = useTranslation();
  const currentIndex = steps.findIndex((step) => step.id === currentId);

  return (
    <nav aria-label={t("connectionForm.steps")} className="flex flex-col">
      {steps.map((step, index) => {
        const isCurrent = index === currentIndex;
        const isDone = index < currentIndex;
        const isLast = index === steps.length - 1;
        const isPending = !isCurrent && !isDone;

        return (
          <button
            key={step.id}
            type="button"
            aria-current={isCurrent ? "step" : undefined}
            onClick={() => onSelect(step.id)}
            className="relative flex items-start gap-3.5 border-0 bg-transparent p-0 pb-7 text-left"
          >
            {!isLast && (
              <span
                className={cx(
                  "absolute top-[34px] -bottom-0.5 left-3.5 w-0.5",
                  isDone ? "bg-accent-strong/60" : "bg-line",
                )}
              />
            )}
            <span
              className={cx(
                "flex size-[30px] shrink-0 items-center justify-center rounded-full border-[1.5px] font-mono text-[13px] font-semibold",
                isCurrent && "border-accent-strong bg-accent-soft text-accent-strong shadow-ring",
                isDone && "border-accent-strong text-accent-strong",
                isPending && "border-line-strong text-dim",
              )}
            >
              {isDone ? <Icon name="check" size="sm" strokeWidth={2.2} /> : index + 1}
            </span>
            <span className="flex flex-col gap-[3px] pt-0.5">
              <span className={cx("text-sm font-semibold", isPending ? "text-dim" : "text-fg")}>
                {t(step.label)}
              </span>
              <span className="text-[12.5px] text-dim">{t(step.hint)}</span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
