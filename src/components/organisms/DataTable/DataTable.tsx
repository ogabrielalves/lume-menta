import { useVirtualizer } from "@tanstack/react-virtual";
import { useEffect, useRef, useState } from "react";
import type { ClipboardEvent, CSSProperties, KeyboardEvent, MouseEvent } from "react";
import type { Column } from "@/types/generated/Column";
import type { TableSort } from "@/types/generated/TableSort";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { useTranslation } from "@/hooks/useTranslation";
import { Icon } from "../../particles/Icon";
import { TypeGlyph } from "../../particles/TypeGlyph";
import { cx } from "@/utils/classNames";
import { getTypeKind } from "@/utils/columnTypes";
import { getSelectionBounds, isCellInBounds } from "@/utils/selection";
import type { SelectionBounds, SelectionMode, TableSelection } from "@/utils/selection";
import { cellToEditableText, editKey, getEditedRowIndexes } from "@/utils/tableChanges";
import type { PendingEdits } from "@/utils/tableChanges";

export type ForeignKeyTarget = { table: string; column: string };

export type DataTableProps = {
  columns: Column[];
  rows: JsonValue[][];
  selection: TableSelection | null;
  onSelectionChange: (selection: TableSelection) => void;
  onOpenMenu?: (x: number, y: number) => void;
  onCopy: () => void;
  onPaste?: (text: string) => void;
  editableColumns?: ReadonlySet<string>;
  pendingValues?: PendingEdits;
  newRowStart?: number;
  onEditCell?: (rowIndex: number, columnName: string, value: string) => void;
  sort?: TableSort | null;
  onToggleSort?: (columnName: string) => void;
  foreignKeys?: ReadonlyMap<string, ForeignKeyTarget>;
  onOpenForeignKey?: (target: ForeignKeyTarget, value: JsonValue) => void;
};

type EditingCell = { rowIndex: number; columnName: string };
type DragState = { mode: SelectionMode; anchorRow: number; anchorColumn: number };
type MeasureColumnWidthArgs = {
  column: Column;
  columnIndex: number;
  rows: JsonValue[][];
  pendingValues: PendingEdits;
  hasSort: boolean;
};

const ROW_HEIGHT = 40;
const INDEX_COLUMN_WIDTH = 56;
const COLUMN_MIN_WIDTH = 180;
const COLUMN_MAX_WIDTH = 600;
const CELL_FONT_SIZE = 13;
const HEADER_FONT_SIZE = 12;
const TYPE_FONT_SIZE = 10;
const HEADER_GLYPH_WIDTH = 14;
const HEADER_SORT_WIDTH = 24;
const HEADER_GAP = 8;
const CELL_HORIZONTAL_PADDING = 28;
const CELL_BORDER_WIDTH = 1;
const AUTOFIT_BUFFER = 4;
const OVERSCAN_ROWS = 12;
const MONO_TYPES = /^(uuid|int|float|numeric|timestamp|date|time|bool|oid|serial)/;
const EMPTY_COLUMNS: ReadonlySet<string> = new Set();
const EMPTY_VALUES: PendingEdits = new Map();
const EMPTY_FOREIGN_KEYS: ReadonlyMap<string, ForeignKeyTarget> = new Map();
const EDGE = "var(--color-accent-strong)";

type CellContentProps = { value: JsonValue; isDefault: boolean };

function CellContent({ value, isDefault }: CellContentProps) {
  const isNull = value === null;
  const isObject = typeof value === "object";

  if (isDefault) return <span className="font-mono text-xs text-dim italic">DEFAULT</span>;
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

function getFontFamily(variable: string, fallback: string): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
  const isMissing = value.length === 0;

  return isMissing ? fallback : value;
}

function measureText(context: CanvasRenderingContext2D, text: string, font: string): number {
  context.font = font;

  return context.measureText(text).width;
}

function cellToText(value: JsonValue | string | undefined): string {
  const isEmpty = value === null || value === undefined;

  if (isEmpty) return "NULL";

  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

function measureColumnWidth({
  column,
  columnIndex,
  rows,
  pendingValues,
  hasSort,
}: MeasureColumnWidthArgs): number {
  const context = document.createElement("canvas").getContext("2d");
  const isUnavailable = context === null;

  if (isUnavailable) return COLUMN_MIN_WIDTH;

  const sansFamily = getFontFamily("--font-sans", "sans-serif");
  const monoFamily = getFontFamily("--font-mono", "monospace");
  const headerNameWidth = measureText(
    context,
    column.name,
    `600 ${HEADER_FONT_SIZE}px ${sansFamily}`,
  );
  const headerTypeWidth = measureText(
    context,
    column.typeName,
    `400 ${TYPE_FONT_SIZE}px ${monoFamily}`,
  );
  const sortWidth = hasSort ? HEADER_SORT_WIDTH + HEADER_GAP : 0;
  const headerWidth =
    HEADER_GLYPH_WIDTH +
    headerNameWidth +
    headerTypeWidth +
    sortWidth +
    HEADER_GAP * 2 +
    CELL_HORIZONTAL_PADDING +
    CELL_BORDER_WIDTH;

  const isMonoColumn = MONO_TYPES.test(column.typeName);
  const bodyFamily = isMonoColumn ? monoFamily : sansFamily;
  const bodyFont = `400 ${CELL_FONT_SIZE}px ${bodyFamily}`;
  const editedFont = `600 ${CELL_FONT_SIZE}px ${bodyFamily}`;
  const widestText = rows.reduce((widest, row, rowIndex) => {
    const key = editKey(rowIndex, column.name);
    const isPending = pendingValues.has(key);
    const rawValue = isPending ? pendingValues.get(key) : row[columnIndex];
    const font = isPending ? editedFont : bodyFont;

    return Math.max(widest, measureText(context, cellToText(rawValue), font));
  }, 0);
  const bodyWidth = widestText + CELL_HORIZONTAL_PADDING + CELL_BORDER_WIDTH;
  const contentWidth = Math.max(headerWidth, bodyWidth) + AUTOFIT_BUFFER;

  return Math.ceil(Math.min(COLUMN_MAX_WIDTH, contentWidth));
}

export function DataTable({
  columns,
  rows,
  selection,
  onSelectionChange,
  onOpenMenu,
  onCopy,
  onPaste,
  editableColumns = EMPTY_COLUMNS,
  pendingValues = EMPTY_VALUES,
  newRowStart = rows.length,
  onEditCell,
  sort = null,
  onToggleSort,
  foreignKeys = EMPTY_FOREIGN_KEYS,
  onOpenForeignKey,
}: DataTableProps) {
  const { t } = useTranslation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const wasCancelledRef = useRef(false);
  const dragRef = useRef<DragState | null>(null);
  const [editing, setEditing] = useState<EditingCell | null>(null);
  const [draft, setDraft] = useState("");
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: OVERSCAN_ROWS,
  });
  const isColumnSelection = selection?.mode === "columns";
  const isEveryRowSelected =
    selection?.mode === "rows" &&
    Math.abs(selection.focus.row - selection.anchor.row) === rows.length - 1;
  const shouldKeepScroll = isColumnSelection || isEveryRowSelected;
  const focusRow = shouldKeepScroll ? null : (selection?.focus.row ?? null);

  useEffect(() => {
    const hasFocusRow = focusRow !== null;

    if (hasFocusRow) virtualizer.scrollToIndex(focusRow, { align: "auto" });
  }, [focusRow, virtualizer]);

  const columnsKey = columns.map((column) => column.name).join("\u0000");
  const columnTracks = columns.map((column) => {
    const width = columnWidths[column.name];
    const isAutoFit = width !== undefined;

    return isAutoFit ? `${width}px` : `minmax(${COLUMN_MIN_WIDTH}px, 1fr)`;
  });
  const gridTemplateColumns = [`${INDEX_COLUMN_WIDTH}px`, ...columnTracks].join(" ");
  const minWidth =
    INDEX_COLUMN_WIDTH +
    columns.reduce((total, column) => total + (columnWidths[column.name] ?? COLUMN_MIN_WIDTH), 0);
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

  useEffect(() => {
    setColumnWidths({});
  }, [columnsKey]);

  function handleHeaderDoubleClick(
    event: MouseEvent<HTMLElement>,
    column: Column,
    columnIndex: number,
  ) {
    const isPrimaryButton = event.button === 0;

    if (!isPrimaryButton) return;

    const width = measureColumnWidth({
      column,
      columnIndex,
      rows,
      pendingValues,
      hasSort: onToggleSort !== undefined,
    });

    setColumnWidths((current) => ({ ...current, [column.name]: width }));
  }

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

  function handleSelectAll(event: MouseEvent<HTMLElement>) {
    const isPrimaryButton = event.button === 0;
    const hasRows = rows.length > 0;
    const shouldSelectAll = isPrimaryButton && hasRows;

    if (!shouldSelectAll) return;

    onSelectionChange({
      mode: "rows",
      anchor: { row: 0, column: 0 },
      focus: { row: rows.length - 1, column: 0 },
    });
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

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const hasModifier = event.ctrlKey || event.metaKey;
    const isCopyShortcut = hasModifier && event.key.toLowerCase() === "c";
    const isEditingInput = event.target instanceof HTMLInputElement;
    const shouldCopy = isCopyShortcut && !isEditingInput && selection !== null;

    if (!shouldCopy) return;

    event.preventDefault();
    onCopy();
  }

  function handlePaste(event: ClipboardEvent<HTMLDivElement>) {
    const isEditingInput = event.target instanceof HTMLInputElement;
    const shouldPaste = !isEditingInput && selection !== null && onPaste !== undefined;

    if (!shouldPaste) return;

    event.preventDefault();
    onPaste(event.clipboardData.getData("text/plain"));
  }

  return (
    <div
      ref={scrollRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
      className="h-full overflow-auto rounded-[inherit]"
    >
      <div role="table" aria-rowcount={rows.length + 1} style={{ minWidth }}>
        <div
          role="row"
          className="sticky top-0 z-10 grid h-11 border-b border-line-strong bg-solid text-xs select-none"
          style={{ gridTemplateColumns }}
        >
          <div
            role="columnheader"
            aria-label={t("dataTable.selectAll")}
            title={t("dataTable.selectAll")}
            onMouseDown={handleSelectAll}
            className="cursor-pointer pr-3 text-right font-mono leading-10 font-medium text-dim hover:bg-hover hover:text-fg"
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
                title={t("dataTable.columnHint")}
                onMouseDown={(event) => handleMouseDown(event, "columns", 0, columnIndex)}
                onMouseEnter={() => handleMouseEnter(0, columnIndex)}
                onContextMenu={(event) => handleContextMenu(event, "columns", 0, columnIndex)}
                onDoubleClick={(event) => handleHeaderDoubleClick(event, column, columnIndex)}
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
                    aria-label={t("dataTable.sortBy", { column: column.name })}
                    title={t("dataTable.sortBy", { column: column.name })}
                    onMouseDown={(event) => event.stopPropagation()}
                    onDoubleClick={(event) => event.stopPropagation()}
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
            const isNewRow = rowIndex >= newRowStart;
            const isRowEdited = editedRows.has(rowIndex);

            return (
              <div
                key={virtualRow.key}
                role="row"
                aria-rowindex={rowNumber + 1}
                className={cx(
                  "group absolute top-0 left-0 grid w-full border-b border-line-row text-[13px] text-fg-soft select-none hover:bg-hover",
                  isNewRow && "bg-accent-faint",
                )}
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
                    isNewRow && "shadow-[inset_3px_0_0_var(--color-accent-strong)]",
                  )}
                >
                  <span
                    className={cx(
                      "flex size-6 items-center justify-center rounded font-mono text-xs font-semibold",
                      isRowSelected
                        ? "bg-accent text-accent-ink"
                        : isNewRow
                          ? "text-accent-strong"
                          : isRowEdited
                            ? "text-warn"
                            : "text-dim",
                    )}
                  >
                    {isNewRow ? "+" : rowNumber}
                  </span>
                </div>
                {row.map((originalValue, columnIndex) => {
                  const column = columns[columnIndex];
                  const key = editKey(rowIndex, column.name);
                  const isEdited = pendingValues.has(key);
                  const value: JsonValue = isEdited
                    ? (pendingValues.get(key) ?? null)
                    : originalValue;
                  const isEditable = isNewRow || editableColumns.has(column.name);
                  const isDefault = isNewRow && !isEdited;
                  const isEditing =
                    editing?.rowIndex === rowIndex && editing.columnName === column.name;
                  const isMonoColumn = MONO_TYPES.test(column.typeName);
                  const shouldHighlight =
                    getTypeKind(column.typeName) === "uuid" && value !== null && !isEdited;
                  const isSelected =
                    bounds !== null && isCellInBounds(bounds, rowIndex, columnIndex);
                  const shouldDrawEdge = isSelected && isCellMode && !isEdited && bounds !== null;
                  const foreignKey = foreignKeys.get(column.name);
                  const hasForeignKeyValue = value !== null && value !== undefined;
                  const canOpenForeignKey =
                    onOpenForeignKey !== undefined &&
                    foreignKey !== undefined &&
                    hasForeignKeyValue;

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
                      title={isEditable ? t("dataTable.editHint") : undefined}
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
                          aria-label={t("dataTable.editCell", {
                            column: column.name,
                            row: rowNumber,
                          })}
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          onKeyDown={handleEditKeyDown}
                          onBlur={commitEditing}
                          className="size-full border-0 bg-raised px-3.5 text-[13px] text-fg outline-2 -outline-offset-2 outline-accent-strong"
                        />
                      ) : (
                        <>
                          <span className="truncate">
                            <CellContent value={value} isDefault={isDefault} />
                          </span>
                          {canOpenForeignKey && (
                            <button
                              type="button"
                              aria-label={t("dataTable.openForeignKey", {
                                table: foreignKey.table,
                                column: foreignKey.column,
                                value: cellToText(value),
                              })}
                              title={t("dataTable.openForeignKey", {
                                table: foreignKey.table,
                                column: foreignKey.column,
                                value: cellToText(value),
                              })}
                              onMouseDown={(event) => event.stopPropagation()}
                              onDoubleClick={(event) => event.stopPropagation()}
                              onClick={(event) => {
                                event.stopPropagation();
                                onOpenForeignKey(foreignKey, value);
                              }}
                              className="ml-auto flex size-5 shrink-0 items-center justify-center rounded border-0 bg-transparent text-dim hover:bg-accent-soft hover:text-accent-strong focus-visible:text-accent-strong"
                            >
                              <Icon name="external" size="sm" />
                            </button>
                          )}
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
