import type { Column } from "@/types/generated/Column";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { translateDefault } from "./translate";
import type { Translate } from "./translate";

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

export function describeSelection(
  mode: SelectionMode,
  bounds: SelectionBounds,
  t: Translate = translateDefault,
): string {
  const rowCount = bounds.rowEnd - bounds.rowStart + 1;
  const columnCount = bounds.columnEnd - bounds.columnStart + 1;
  const cellCount = rowCount * columnCount;

  if (mode === "rows") {
    const isSingleRow = rowCount === 1;
    return t(isSingleRow ? "selection.rowOne" : "selection.rowOther", { count: rowCount });
  }
  if (mode === "columns") {
    const isSingleColumn = columnCount === 1;
    return t(isSingleColumn ? "selection.columnOne" : "selection.columnOther", {
      count: columnCount,
    });
  }

  const isSingleCell = cellCount === 1;
  return t(isSingleCell ? "selection.cellOne" : "selection.cellOther", { count: cellCount });
}

export function describeSelectedRows(
  bounds: SelectionBounds,
  t: Translate = translateDefault,
): string {
  const isSingleRow = bounds.rowStart === bounds.rowEnd;

  if (isSingleRow) return t("selection.singleRow", { row: bounds.rowStart + 1 });

  return t("selection.rowRange", { start: bounds.rowStart + 1, end: bounds.rowEnd + 1 });
}
