import { useTranslation } from "@/hooks/useTranslation";
import { Button } from "../../atoms/Button";
import { IconButton } from "../../atoms/IconButton";
import { Spinner } from "../../atoms/Spinner";
import { Icon } from "../../particles/Icon";
import { HighlightedSql } from "../../molecules/HighlightedSql";

export type PendingChangesBarProps = {
  count: number;
  sqlLines: string[];
  isSqlOpen: boolean;
  isApplying: boolean;
  onToggleSql: () => void;
  onDiscard: () => void;
  onApply: () => void;
};

export function PendingChangesBar({
  count,
  sqlLines,
  isSqlOpen,
  isApplying,
  onToggleSql,
  onDiscard,
  onApply,
}: PendingChangesBarProps) {
  const { t } = useTranslation();
  const isSingle = count === 1;
  const countLabel = isSingle
    ? t("pendingChanges.countOne", { count })
    : t("pendingChanges.countOther", { count });

  return (
    <div className="flex animate-bar-up flex-wrap items-center gap-3">
      {isSqlOpen && (
        <div
          role="dialog"
          aria-label={t("pendingChanges.sqlLabel")}
          className="absolute right-5 bottom-16 z-20 flex w-[min(36rem,calc(100%-2.5rem))] animate-pop flex-col rounded-2xl border border-line-strong bg-raised shadow-menu"
        >
          <div className="flex items-center gap-3 border-b border-line py-2 pr-2 pl-4">
            <span className="flex flex-1 items-center gap-1.5 text-3xs font-semibold tracking-caps text-muted uppercase">
              <span className="size-1 bg-accent-strong" />
              {t("pendingChanges.sqlTitle")}
            </span>
            <IconButton icon="close" label={t("common.close")} tone="muted" onClick={onToggleSql} />
          </div>
          <div className="flex max-h-64 flex-col gap-1.5 overflow-auto px-5 py-4 font-mono text-xs leading-relaxed text-fg-soft">
            {sqlLines.map((line, index) => (
              <div key={index} className="break-words whitespace-pre-wrap">
                <HighlightedSql sql={line} />
              </div>
            ))}
          </div>
        </div>
      )}

      <span className="flex h-[38px] items-center gap-2 rounded-xl bg-warn-soft px-3 text-[13px] font-semibold text-warn-ink">
        <Icon name="warning" />
        {countLabel}
      </span>
      <Button onClick={onDiscard} disabled={isApplying}>
        <Icon name="refresh" size="sm" />
        {t("pendingChanges.discard")}
      </Button>
      <div className="flex h-[38px] items-stretch overflow-hidden rounded-xl bg-accent text-accent-ink shadow-glow">
        <button
          type="button"
          onClick={onApply}
          disabled={isApplying}
          className="flex items-center gap-2.5 border-0 bg-transparent pr-3.5 pl-3.5 text-[13px] font-bold text-inherit disabled:opacity-60"
        >
          {isApplying ? (
            <Spinner />
          ) : (
            <span className="flex h-5 min-w-5 items-center justify-center rounded bg-accent-ink px-1.5 font-mono text-xs font-bold text-accent">
              {count}
            </span>
          )}
          {t("pendingChanges.apply")}
        </button>
        <button
          type="button"
          aria-label={t("pendingChanges.showSql")}
          aria-expanded={isSqlOpen}
          onClick={onToggleSql}
          className="flex w-9 items-center justify-center border-0 border-l border-l-accent-ink/25 bg-transparent text-inherit"
        >
          <span className="rotate-180">
            <Icon name="chevronDown" />
          </span>
        </button>
      </div>
    </div>
  );
}
