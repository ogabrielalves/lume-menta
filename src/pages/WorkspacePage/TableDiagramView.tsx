import { useCallback, useMemo, useState } from "react";
import { EmptyState } from "@/components/atoms/EmptyState";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { IconButton } from "@/components/atoms/IconButton";
import { Spinner } from "@/components/atoms/Spinner";
import { EntityDiagram } from "@/components/organisms/EntityDiagram";
import { SearchInput } from "@/components/molecules/SearchInput";
import { useAsyncData } from "@/hooks/useAsyncData";
import * as schemaService from "@/services/schemaService";
import { useSqlContext } from "@/hooks/useSqlContext";
import { useTranslation } from "@/hooks/useTranslation";
import { layoutDiagram } from "@/utils/diagramLayout";

type TableDiagramViewProps = {
  sessionId: string;
  table: string;
  allTables: string[];
  onBack: () => void;
};

const ZOOM_STEP = 0.15;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2;
const ZOOM_BUTTON = "rounded-none text-xl text-fg";

function roundZoom(value: number): number {
  return Math.round(value * 100) / 100;
}

export function TableDiagramView({ sessionId, table, allTables, onBack }: TableDiagramViewProps) {
  const { schema } = useSqlContext();
  const { t } = useTranslation();
  const [focusTable, setFocusTable] = useState(table);
  const [zoom, setZoom] = useState(1);
  const [search, setSearch] = useState("");

  const load = useCallback(
    () => schemaService.getDiagram(sessionId, schema, focusTable),
    [sessionId, schema, focusTable],
  );
  const { data: diagram, error, isLoading } = useAsyncData(load);
  const layout = useMemo(() => (diagram ? layoutDiagram(diagram) : null), [diagram]);

  const hasNoRelations = diagram !== null && diagram.relations.length === 0;

  function handleSearch() {
    const query = search.trim().toLowerCase();
    const match =
      allTables.find((name) => name.toLowerCase() === query) ??
      allTables.find((name) => name.toLowerCase().includes(query));

    if (match) {
      setFocusTable(match);
      setSearch("");
    }
  }

  function renderCanvas() {
    if (isLoading)
      return (
        <div className="p-6">
          <Spinner />
        </div>
      );
    if (error)
      return (
        <div className="p-6">
          <ErrorMessage message={error} />
        </div>
      );
    if (!layout) return <EmptyState message={t("diagram.noData")} />;

    return (
      <EntityDiagram
        layout={layout}
        focusTable={focusTable}
        zoom={zoom}
        onFocusTable={setFocusTable}
      />
    );
  }

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b border-line bg-panel px-5 py-3">
        <IconButton icon="back" label={t("structure.backToData")} onClick={onBack} />
        <div className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-3xs font-semibold tracking-caps text-muted uppercase">
            <span className="size-1 bg-accent-strong" />
            {t("structure.erDiagram")}
          </span>
          <h1 className="text-lg leading-tight font-bold tracking-tight">{focusTable}</h1>
        </div>
        <span className="flex-1" />
        <form
          className="min-w-64"
          onSubmit={(event) => {
            event.preventDefault();
            handleSearch();
          }}
        >
          <SearchInput
            label={t("diagram.searchLabel")}
            placeholder={t("diagram.searchPlaceholder")}
            value={search}
            onChange={setSearch}
            list="diagram-tables"
          />
          <datalist id="diagram-tables">
            {allTables.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </form>
      </header>

      <div className="relative min-h-0 flex-1 overflow-auto bg-app bg-dotgrid">
        {renderCanvas()}
        {hasNoRelations && (
          <p className="absolute bottom-6 left-6 text-sm text-muted">{t("diagram.noRelations")}</p>
        )}
      </div>

      <div
        role="group"
        aria-label={t("diagram.zoom")}
        className="absolute right-6 bottom-6 z-5 flex flex-col overflow-hidden rounded-lg border border-line-strong bg-card"
      >
        <button
          type="button"
          aria-label={t("diagram.zoomIn")}
          className={`size-11 border-0 bg-transparent hover:bg-chip ${ZOOM_BUTTON}`}
          onClick={() => setZoom((current) => Math.min(MAX_ZOOM, roundZoom(current + ZOOM_STEP)))}
        >
          +
        </button>
        <button
          type="button"
          aria-label={t("diagram.zoomOut")}
          className={`size-11 border-0 border-t border-line-strong bg-transparent hover:bg-chip ${ZOOM_BUTTON}`}
          onClick={() => setZoom((current) => Math.max(MIN_ZOOM, roundZoom(current - ZOOM_STEP)))}
        >
          −
        </button>
        <button
          type="button"
          aria-label={t("diagram.fit")}
          className="flex size-11 items-center justify-center border-0 border-t border-line-strong bg-transparent text-accent-strong hover:bg-chip"
          onClick={() => setZoom(1)}
        >
          <svg
            className="size-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
          </svg>
        </button>
      </div>
    </div>
  );
}
