import { useTranslation } from "@/hooks/useTranslation";
import { cx } from "@/utils/classNames";
import { DIAGRAM_CARD_WIDTH } from "@/utils/diagramLayout";
import type { DiagramLayout } from "@/utils/diagramLayout";
import { Icon } from "../../particles/Icon";

export type EntityDiagramProps = {
  layout: DiagramLayout;
  focusTable: string;
  zoom: number;
  onFocusTable: (table: string) => void;
};

const MARKER_ID = "entity-diagram-arrow";
const LABEL_OFFSET = 12;

export function EntityDiagram({ layout, focusTable, zoom, onFocusTable }: EntityDiagramProps) {
  const { t } = useTranslation();

  return (
    <div className="relative" style={{ width: layout.width * zoom, height: layout.height * zoom }}>
      <div
        className="absolute origin-top-left"
        style={{ width: layout.width, height: layout.height, transform: `scale(${zoom})` }}
      >
        <svg
          width={layout.width}
          height={layout.height}
          className="absolute inset-0 overflow-visible fill-none stroke-accent stroke-2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <defs>
            <marker
              id={MARKER_ID}
              orient="auto"
              markerWidth="6"
              markerHeight="6"
              refX="5"
              refY="3"
              markerUnits="userSpaceOnUse"
              viewBox="0 0 6 6"
            >
              <path d="M0 0 L6 3 L0 6 Z" className="fill-accent stroke-none" />
            </marker>
          </defs>
          {layout.edges.map((edge) => {
            const direction = edge.isParentOnLeft ? 1 : -1;
            const curve = `M ${edge.childX} ${edge.childY} C ${edge.childX + edge.curveOffset} ${edge.childY}, ${edge.parentX - edge.curveOffset} ${edge.parentY}, ${edge.parentX} ${edge.parentY}`;

            return (
              <g key={edge.id}>
                <title>{edge.label}</title>
                <path d={curve} markerEnd={`url(#${MARKER_ID})`} />
                <text
                  x={edge.parentX + direction * LABEL_OFFSET}
                  y={edge.parentY - 8}
                  textAnchor="middle"
                  className="fill-muted stroke-none text-xs"
                >
                  1
                </text>
                <text
                  x={edge.childX - direction * LABEL_OFFSET}
                  y={edge.childY - 8}
                  textAnchor="middle"
                  className="fill-muted stroke-none text-xs"
                >
                  N
                </text>
              </g>
            );
          })}
        </svg>

        {layout.tables.map(({ table, x, y }) => {
          const isFocus = table.name === focusTable;

          return (
            <div
              key={table.name}
              className={cx(
                "absolute overflow-hidden rounded-2xl border bg-raised shadow-card",
                isFocus ? "border-accent-strong" : "border-line-strong",
              )}
              style={{ left: x, top: y, width: DIAGRAM_CARD_WIDTH }}
            >
              <header className="flex h-13 items-center gap-2.5 bg-chip px-4">
                <span className="text-warn">
                  <Icon name="table" />
                </span>
                <button
                  type="button"
                  disabled={isFocus}
                  title={isFocus ? undefined : t("diagram.focusTable")}
                  onClick={() => onFocusTable(table.name)}
                  className="min-w-0 flex-1 truncate border-0 bg-transparent p-0 text-left font-mono text-sm font-semibold text-fg disabled:cursor-default"
                >
                  {table.name}
                </button>
                <span className="text-2xs text-muted">
                  {t("diagram.columnCount", { count: table.columns.length })}
                </span>
              </header>
              {table.columns.map((column) => (
                <div
                  key={column.name}
                  className="flex h-9 items-center gap-2.5 border-t border-line-row px-4 text-xs"
                >
                  <span
                    className={cx(
                      "w-6.5 font-mono text-3xs font-bold",
                      column.isPrimary ? "text-accent-strong" : "text-sky",
                    )}
                  >
                    {column.isPrimary ? "PK" : column.isForeign ? "FK" : ""}
                  </span>
                  <span className="flex-1 truncate font-mono">{column.name}</span>
                  <span className="font-mono text-2xs text-dim">{column.typeName}</span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
