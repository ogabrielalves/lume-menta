import { Button } from "../../atoms/Button";
import { useTranslation } from "@/hooks/useTranslation";
import { Icon } from "../../particles/Icon";

export type PaginationProps = {
  page: number;
  totalPages?: number;
  hasPrevious: boolean;
  hasNext: boolean;
  isDisabled?: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onLast: () => void;
};

export function Pagination({
  page,
  totalPages,
  hasPrevious,
  hasNext,
  isDisabled = false,
  onPrevious,
  onNext,
  onLast,
}: PaginationProps) {
  const { t } = useTranslation();
  const hasTotal = totalPages !== undefined;

  return (
    <nav aria-label={t("pagination.label")} className="flex items-center gap-2">
      <Button
        onClick={onPrevious}
        disabled={!hasPrevious || isDisabled}
        aria-label={t("pagination.previousPage")}
      >
        <Icon name="arrowLeft" size="sm" />
        {t("pagination.previous")}
      </Button>
      <span
        aria-live="polite"
        className="flex h-[38px] items-center gap-1.5 rounded-xl border border-line-strong bg-field px-3 font-mono text-xs text-muted"
      >
        {t("pagination.page")} <strong className="font-semibold text-fg">{page}</strong>
        {hasTotal && (
          <>
            {t("pagination.of")} <span className="text-fg-soft">{totalPages}</span>
          </>
        )}
      </span>
      <Button
        onClick={onNext}
        disabled={!hasNext || isDisabled}
        aria-label={t("pagination.nextPage")}
      >
        {t("pagination.next")}
        <Icon name="arrow" size="sm" />
      </Button>
      <Button
        onClick={onLast}
        disabled={!hasNext || isDisabled}
        aria-label={t("pagination.lastPage")}
      >
        {t("pagination.last")}
        <Icon name="updown" size="sm" />
      </Button>
    </nav>
  );
}
