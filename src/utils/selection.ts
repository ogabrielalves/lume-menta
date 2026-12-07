import type { Column } from "@/types/generated/Column";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";

export type SelectionMode = "cells" | "rows" | "columns";
export type CellPosition = { row: number; column: number };

export type TableSelection = {
  mode: SelectionMode;
  anchor: CellPosition;
  focus: CellPosition;
};

export type SelectionBounds = {
  rowStart: number;
  rowEnd: number;
  columnStart: number;
  columnEnd: number;
};

export function getSelectionBounds(
  selection: TableSelection,
  rowCount: number,
  columnCount: number,
): SelectionBounds {
  const { mode, anchor, focus } = selection;
  const isRowMode = mode === "rows";
  const isColumnMode = mode === "columns";

  return {
    rowStart: isColumnMode ? 0 : Math.min(anchor.row, focus.row),
    rowEnd: isColumnMode ? rowCount - 1 : Math.max(anchor.row, focus.row),
    columnStart: isRowMode ? 0 : Math.min(anchor.column, focus.column),
    columnEnd: isRowMode ? columnCount - 1 : Math.max(anchor.column, focus.column),
  };
}

export function isCellInBounds(bounds: SelectionBounds, row: number, column: number): boolean {
  const isRowInside = row >= bounds.rowStart && row <= bounds.rowEnd;
  const isColumnInside = column >= bounds.columnStart && column <= bounds.columnEnd;

  return isRowInside && isColumnInside;
}

export function sliceSelection(
  columns: Column[],
  rows: JsonValue[][],
  bounds: SelectionBounds,
): { columns: Column[]; rows: JsonValue[][] } {
  return {
    columns: columns.slice(bounds.columnStart, bounds.columnEnd + 1),
    rows: rows
      .slice(bounds.rowStart, bounds.rowEnd + 1)
      .map((row) => row.slice(bounds.columnStart, bounds.columnEnd + 1)),
  };
}

export function describeSelection(mode: SelectionMode, bounds: SelectionBounds): string {
  const rowCount = bounds.rowEnd - bounds.rowStart + 1;
  const columnCount = bounds.columnEnd - bounds.columnStart + 1;

  if (mode === "rows") return `${rowCount} ${rowCount === 1 ? "linha" : "linhas"}`;
  if (mode === "columns") return `${columnCount} ${columnCount === 1 ? "coluna" : "colunas"}`;

  const cellCount = rowCount * columnCount;
  return `${cellCount} ${cellCount === 1 ? "célula" : "células"}`;
}

export function describeSelectedRows(bounds: SelectionBounds): string {
  const isSingleRow = bounds.rowStart === bounds.rowEnd;

  if (isSingleRow) return `Linha ${bounds.rowStart + 1}`;

  return `Linhas ${bounds.rowStart + 1}–${bounds.rowEnd + 1}`;
}
