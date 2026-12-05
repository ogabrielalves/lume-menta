import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent, MouseEvent } from "react";
import type { Column } from "@/types/generated/Column";
import type { TableSort } from "@/types/generated/TableSort";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { Icon } from "../../particles/Icon";
import { TypeGlyph } from "../../particles/TypeGlyph";
import { cx } from "@/utils/classNames";
import { getTypeKind } from "@/utils/columnTypes";
import { getSelectionBounds, isCellInBounds } from "@/utils/selection";
import type { SelectionBounds, SelectionMode, TableSelection } from "@/utils/selection";
import { cellToEditableText, editKey, getEditedRowIndexes } from "@/utils/tableChanges";

export type DataTableProps = {
  columns: Column[];
  rows: JsonValue[][];
  selection: TableSelection | null;
  onSelectionChange: (selection: TableSelection) => void;
  onOpenMenu?: (x: number, y: number) => void;
  editableColumns?: ReadonlySet<string>;
  pendingValues?: ReadonlyMap<string, string>;
  onEditCell?: (rowIndex: number, columnName: string, value: string) => void;
  sort?: TableSort | null;
  onToggleSort?: (columnName: string) => void;
};

type EditingCell = { rowIndex: number; columnName: string };
type DragState = { mode: SelectionMode; anchorRow: number; anchorColumn: number };

const ROW_HEIGHT = 40;
const INDEX_COLUMN_WIDTH = 56;
const COLUMN_MIN_WIDTH = 180;
const OVERSCAN_ROWS = 12;
const MONO_TYPES = /^(uuid|int|float|numeric|timestamp|date|time|bool|oid|serial)/;
const EMPTY_COLUMNS: ReadonlySet<string> = new Set();
const EMPTY_VALUES: ReadonlyMap<string, string> = new Map();
const EDGE = "var(--color-accent-strong)";

type CellContentProps = { value: JsonValue };

function CellContent({ value }: CellContentProps) {
  const isNull = value === null;
  const isObject = typeof value === "object";

  if (isNull) return <span className="text-xs text-dim italic">NULL</span>;
  if (isObject) return <>{JSON.stringify(value)}</>;
  return <>{String(value)}</>;
}

function getEdgeStyle(bounds: SelectionBounds, row: number, column: number): CSSProperties {
  const edges = [
    row === bounds.rowStart && `inset 0 2px 0 0 ${EDGE}`,
    row === bounds.rowEnd && `inset 0 -2px 0 0 ${EDGE}`,
    column === bounds.columnStart && `inset 2px 0 0 0 ${EDGE}`,
    column === bounds.columnEnd && `inset -2px 0 0 0 ${EDGE}`,
  ].filter(Boolean);

  return { boxShadow: edges.join(", ") };
}

export function DataTable({
  columns,
  rows,
  selection,
  onSelectionChange,
  onOpenMenu,
  editableColumns = EMPTY_COLUMNS,
  pendingValues = EMPTY_VALUES,
  onEditCell,
  sort = null,
  onToggleSort,
}: DataTableProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const wasCancelledRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [draft, setDraft] = useState("");
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN_ROWS,
  });

  const gridTemplateColumns = `${INDEX_COLUMN_WIDTH}px repeat(${columns.length}, minmax(${COLUMN_MIN_WIDTH}px, 1fr))`;
  const minWidth = INDEX_COLUMN_WIDTH + columns.length * COLUMN_MIN_WIDTH;
  const editedRows = getEditedRowIndexes(pendingValues);
  const bounds = selection ? getSelectionBounds(selection, rows.length, columns.length) : null;
  const isCellMode = selection?.mode === "cells";

  useEffect(() => {
    function stopDragging() {
      dragRef.current = null;
    }

    window.addEventListener("mouseup", stopDragging);

    return () => window.removeEventListener("mouseup", stopDragging);
  }, []);

  function handleMouseDown(
    event: MouseEvent<HTMLElement>,
    mode: SelectionMode,
    row: number,
    column: number,
  ) {
    const isPrimaryButton = event.button === 0;
    const isEditingInput = event.target instanceof HTMLInputElement;
    const shouldStartDrag = isPrimaryButton && !isEditingInput;

    if (!shouldStartDrag) return;

    dragRef.current = { mode, anchorRow: row, anchorColumn: column };
    onSelectionChange({ mode, anchor: { row, column }, focus: { row, column } });
  }

  function handleMouseEnter(row: number, column: number) {
    const drag = dragRef.current;

    if (!drag) return;

    const isRowMode = drag.mode === "rows";
    const isColumnMode = drag.mode === "columns";

    onSelectionChange({
      mode: drag.mode,
      anchor: { row: drag.anchorRow, column: drag.anchorColumn },
      focus: {
        row: isColumnMode ? drag.anchorRow : row,
        column: isRowMode ? drag.anchorColumn : column,
      },
    });
  }

  function handleContextMenu(
    event: MouseEvent<HTMLElement>,
    mode: SelectionMode,
    row: number,
    column: number,
  ) {
    const hasMenu = onOpenMenu !== undefined;

    if (!hasMenu) return;

    event.preventDefault();
    const isHeader = mode === "columns";
    const isInsideSelection = bounds !== null && isCellInBounds(bounds, row, column);
    const isModeCompatible = !isHeader || selection?.mode === "columns";
    const shouldKeepSelection = isInsideSelection && isModeCompatible;

    if (!shouldKeepSelection) {
      onSelectionChange({ mode, anchor: { row, column }, focus: { row, column } });
    }

    onOpenMenu(event.clientX, event.clientY);
  }

  function startEditing(rowIndex: number, columnName: string, currentText: string) {
    wasCancelledRef.current = false;
    setDraft(currentText);
    setEditing({ rowIndex, columnName });
  }

  function commitEditing() {
    const wasCancelled = wasCancelledRef.current;

    if (!editing || wasCancelled) return;

    onEditCell?.(editing.rowIndex, editing.columnName, draft);
    setEditing(null);
  }

  function handleEditKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      commitEditing();
    }

    if (event.key === "Escape") {
      event.preventDefault();
      wasCancelledRef.current = true;
      setEditing(null);
    }
  }

  return (
    <div ref={scrollRef} className="h-full overflow-auto">
      <div role="table" aria-rowcount={rows.length + 1} style={{ minWidth }}>
        <div
          role="row"
          className="sticky top-0 z-10 grid h-10 border-b border-line-strong bg-panel text-xs select-none"
          style={{ gridTemplateColumns }}
        >
          <div
            role="columnheader"
            className="pr-3 text-right font-mono leading-10 font-medium text-dim"
          >
            #
          </div>
          {columns.map((column, columnIndex) => {
            const isColumnSelected =
              selection?.mode === "columns" &&
              bounds !== null &&
              columnIndex >= bounds.columnStart &&
              columnIndex <= bounds.columnEnd;

            return (
              <div
                key={column.name}
                role="columnheader"
                aria-selected={isColumnSelected}
                title="Clique para selecionar a coluna"
                onMouseDown={(event) => handleMouseDown(event, "columns", 0, columnIndex)}
                onMouseEnter={() => handleMouseEnter(0, columnIndex)}
                onContextMenu={(event) => handleContextMenu(event, "columns", 0, columnIndex)}
                className={cx(
                  "group/header flex cursor-pointer items-center gap-2 border-r border-line px-3.5 font-semibold whitespace-nowrap",
                  isColumnSelected ? "bg-accent-soft text-accent-strong" : "hover:bg-hover",
                )}
              >
                <span className={isColumnSelected ? "text-accent-strong" : "text-dim"}>
                  <TypeGlyph kind={getTypeKind(column.typeName)} />
                </span>
                <span
                  className={cx("truncate", isColumnSelected ? "text-accent-strong" : "text-fg")}
                >
                  {column.name}
                </span>
                <span className="truncate font-mono text-3xs font-normal text-dim">
                  {column.typeName}
                </span>
                {onToggleSort && (
                  <button
                    type="button"
                    aria-label={`Ordenar por ${column.name}`}
                    title={`Ordenar por ${column.name}`}
                    onMouseDown={(event) => event.stopPropagation()}
                    onClick={() => onToggleSort(column.name)}
                    className={cx(
                      "ml-auto flex size-6 shrink-0 items-center justify-center rounded border-0 bg-transparent",
                      sort?.column === column.name
                        ? "text-accent-strong"
                        : "text-dim opacity-0 group-hover/header:opacity-100 hover:text-fg focus-visible:opacity-100",
                    )}
                  >
                    <Icon
                      name={
                        sort?.column !== column.name
                          ? "updown"
                          : sort.isDescending
                            ? "chevronDown"
                            : "up"
                      }
                      size="sm"
                    />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="relative" style={{ height: virtualizer.getTotalSize() }}>
          {virtualizer.getVirtualItems().map((virtualRow) => {
            const rowIndex = virtualRow.index;
            const row = rows[rowIndex];
            const rowNumber = rowIndex + 1;
            const isRowSelected =
              selection?.mode === "rows" &&
              bounds !== null &&
              rowIndex >= bounds.rowStart &&
              rowIndex <= bounds.rowEnd;
            const isRowEdited = editedRows.has(rowIndex);

            return (
              <div
                key={virtualRow.key}
                role="row"
                aria-rowindex={rowNumber + 1}
                className="group absolute top-0 left-0 grid w-full border-b border-line-row bg-app text-[13px] text-fg-soft select-none hover:bg-hover"
                style={{
                  gridTemplateColumns,
                  height: virtualRow.size,
                  transform: `translateY(${virtualRow.start}px)`,
                }}
              >
                <div
                  role="cell"
                  onMouseDown={(event) => handleMouseDown(event, "rows", rowIndex, 0)}
                  onMouseEnter={() => handleMouseEnter(rowIndex, 0)}
                  onContextMenu={(event) => handleContextMenu(event, "rows", rowIndex, 0)}
                  className={cx(
                    "flex cursor-pointer items-center justify-center",
                    isRowEdited && "shadow-[inset_3px_0_0_var(--color-warn)]",
                  )}
                >
                  <span
                    className={cx(
                      "flex size-6 items-center justify-center rounded font-mono text-xs font-semibold",
                      isRowSelected
                        ? "bg-accent text-accent-ink"
                        : isRowEdited
                          ? "text-warn"
                          : "text-dim",
                    )}
                  >
                    {rowNumber}
                  </span>
                </div>
                {row.map((originalValue, columnIndex) => {
                  const column = columns[columnIndex];
                  const key = editKey(rowIndex, column.name);
                  const isEdited = pendingValues.has(key);
                  const value: JsonValue = isEdited
                    ? (pendingValues.get(key) ?? null)
                    : originalValue;
                  const isEditable = editableColumns.has(column.name);
                  const isEditing =
                    editing?.rowIndex === rowIndex && editing.columnName === column.name;
                  const isMonoColumn = MONO_TYPES.test(column.typeName);
                  const shouldHighlight =
                    getTypeKind(column.typeName) === "uuid" && value !== null && !isEdited;
                  const isSelected =
                    bounds !== null && isCellInBounds(bounds, rowIndex, columnIndex);
                  const shouldDrawEdge = isSelected && isCellMode && !isEdited && bounds !== null;

                  return (
                    <div
                      key={column.name}
                      role="cell"
                      aria-selected={isSelected}
                      onMouseDown={(event) =>
                        handleMouseDown(event, "cells", rowIndex, columnIndex)
                      }
                      onMouseEnter={() => handleMouseEnter(rowIndex, columnIndex)}
                      onContextMenu={(event) =>
                        handleContextMenu(event, "cells", rowIndex, columnIndex)
                      }
                      onDoubleClick={() =>
                        isEditable &&
                        !isEditing &&
                        startEditing(rowIndex, column.name, cellToEditableText(value))
                      }
                      title={isEditable ? "Dê dois cliques para editar" : undefined}
                      style={
                        shouldDrawEdge ? getEdgeStyle(bounds, rowIndex, columnIndex) : undefined
                      }
                      className={cx(
                        "relative flex items-center truncate border-r border-line-row whitespace-nowrap",
                        isEditing ? "p-0" : "px-3.5",
                        isMonoColumn && "font-mono",
                        shouldHighlight && "text-accent-strong",
                        isEditable && !isEditing && "cursor-text",
                        isSelected && !isEdited && "bg-accent-soft",
                        isEdited &&
                          "animate-edited bg-warn/13 font-semibold text-warn-ink shadow-[inset_0_0_0_1.5px_var(--color-warn)]",
                      )}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          aria-label={`Editar ${column.name} da linha ${rowNumber}`}
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          onKeyDown={handleEditKeyDown}
                          onBlur={commitEditing}
                          className="size-full border-0 bg-raised px-3.5 text-[13px] text-fg outline-2 -outline-offset-2 outline-accent-strong"
                        />
                      ) : (
                        <>
                          <span className="truncate">
                            <CellContent value={value} />
                          </span>
                          {isEdited && (
                            <span
                              aria-hidden="true"
                              className="absolute top-1.75 right-1.75 size-1.75 rounded-full bg-warn"
                            />
                          )}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
