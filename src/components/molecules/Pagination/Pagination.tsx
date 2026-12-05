import { Button } from "../../atoms/Button";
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
  const hasTotal = totalPages !== undefined;

  return (
    <nav aria-label="Paginação" className="flex items-center gap-2">
      <Button
        onClick={onPrevious}
        disabled={!hasPrevious || isDisabled}
        aria-label="Página anterior"
      >
        <Icon name="back" size="sm" />
        Anterior
      </Button>
      <span
        aria-live="polite"
        className="flex h-9 items-center gap-1.5 rounded-[7px] border border-line-strong bg-field px-3 font-mono text-xs text-muted"
      >
        Página <strong className="font-semibold text-fg">{page}</strong>
        {hasTotal && (
          <>
            de <span className="text-fg-soft">{totalPages}</span>
          </>
        )}
      </span>
      <Button onClick={onNext} disabled={!hasNext || isDisabled} aria-label="Próxima página">
        Próxima
        <Icon name="arrow" size="sm" />
      </Button>
      <Button onClick={onLast} disabled={!hasNext || isDisabled} aria-label="Última página">
        Última
        <Icon name="updown" size="sm" />
      </Button>
    </nav>
  );
}
