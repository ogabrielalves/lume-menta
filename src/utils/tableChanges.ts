import type { SelectionBounds } from "./selection";
import { toCqlLiteral } from "./cql";
import { isCassandra, isMysql, quoteIdentifier } from "./sql";
import type { Column } from "@/types/generated/Column";
import type { RowInsert } from "@/types/generated/RowInsert";
import type { RowKey } from "@/types/generated/RowKey";
import type { RowChange } from "@/types/generated/RowChange";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";

export type PendingValue = string | null;
export type PendingEdits = ReadonlyMap<string, PendingValue>;

const SIMPLE_IDENTIFIER = /^[a-z_][a-z0-9_]*$/;
const KEY_SEPARATOR = ":";

export function editKey(rowIndex: number, columnName: string): string {
  return `${rowIndex}${KEY_SEPARATOR}${columnName}`;
}

export function parseEditKey(key: string): { rowIndex: number; columnName: string } {
  const separatorIndex = key.indexOf(KEY_SEPARATOR);

  return {
    rowIndex: Number(key.slice(0, separatorIndex)),
    columnName: key.slice(separatorIndex + 1),
  };
}

export function cellToEditableText(value: JsonValue | undefined): string {
  const isEmpty = value === null || value === undefined;

  if (isEmpty) return "";

  return typeof value === "object" ? JSON.stringify(value) : String(value);
}

export function toRowChanges(
  edits: PendingEdits,
  rows: JsonValue[][],
  columns: Column[],
  primaryColumns: string[],
): RowChange[] {
  const primaryIndexes = primaryColumns.map((name) =>
    columns.findIndex((column) => column.name === name),
  );

  const existingEdits = [...edits.entries()].filter(
    ([key]) => parseEditKey(key).rowIndex < rows.length,
  );

  return existingEdits.map(([key, value]) => {
    const { rowIndex, columnName } = parseEditKey(key);
    const row = rows[rowIndex];

    return {
      key: primaryColumns.map((column, position) => ({
        column,
        value: cellToEditableText(row[primaryIndexes[position]]),
      })),
      column: columnName,
      value,
    };
  });
}

export function toRowKeys(
  rowIndexes: number[],
  rows: JsonValue[][],
  columns: Column[],
  primaryColumns: string[],
): RowKey[] {
  const primaryIndexes = primaryColumns.map((name) =>
    columns.findIndex((column) => column.name === name),
  );

  return rowIndexes.map((rowIndex) => ({
    key: primaryColumns.map((column, position) => ({
      column,
      value: cellToEditableText(rows[rowIndex][primaryIndexes[position]]),
    })),
  }));
}

function formatIdentifier(identifier: string, engine: string): string {
  const isSimple = SIMPLE_IDENTIFIER.test(identifier);

  return isSimple ? identifier : quoteIdentifier(identifier, engine);
}

function formatLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

function formatValue(value: string, column: string, columns: Column[], engine: string): string {
  const typeName = columns.find((item) => item.name === column)?.typeName ?? "text";

  return isCassandra(engine) ? toCqlLiteral(value, typeName) : formatLiteral(value);
}

export function buildChangeSql(
  table: string,
  changes: RowChange[],
  engine = "postgresql",
  columns: Column[] = [],
): string[] {
  return changes.map((change) => {
    const conditions = change.key
      .map((key) => {
        const literal = formatValue(key.value, key.column, columns, engine);

        return `${formatIdentifier(key.column, engine)} = ${literal}`;
      })
      .join(" AND ");
    const value =
      change.value === null ? "NULL" : formatValue(change.value, change.column, columns, engine);

    return `UPDATE ${formatIdentifier(table, engine)} SET ${formatIdentifier(change.column, engine)} = ${value} WHERE ${conditions};`;
  });
}

export function toRowInserts(
  edits: PendingEdits,
  firstNewRow: number,
  newRowCount: number,
  columns: Column[],
): RowInsert[] {
  return Array.from({ length: newRowCount }, (_, offset) => {
    const rowIndex = firstNewRow + offset;
    const filledColumns = columns.filter((column) => edits.has(editKey(rowIndex, column.name)));

    return {
      values: filledColumns.map((column) => ({
        column: column.name,
        value: edits.get(editKey(rowIndex, column.name)) ?? null,
      })),
    };
  });
}

export function buildInsertSql(
  table: string,
  inserts: RowInsert[],
  engine = "postgresql",
  columns: Column[] = [],
): string[] {
  const tableName = formatIdentifier(table, engine);
  const emptyInsert = isMysql(engine)
    ? `INSERT INTO ${tableName} () VALUES ();`
    : `INSERT INTO ${tableName} DEFAULT VALUES;`;

  return inserts.map((insert) => {
    const hasValues = insert.values.length > 0;

    if (!hasValues) return emptyInsert;

    const names = insert.values.map((item) => formatIdentifier(item.column, engine)).join(", ");
    const values = insert.values
      .map((item) =>
        item.value === null ? "NULL" : formatValue(item.value, item.column, columns, engine),
      )
      .join(", ");

    return `INSERT INTO ${tableName} (${names}) VALUES (${values});`;
  });
}

export function cloneRowEdits(
  edits: PendingEdits,
  sourceRow: JsonValue[],
  columns: Column[],
  targetRow: number,
  skippedColumns: string[],
): Map<string, PendingValue> {
  const next = new Map(edits);

  columns.forEach((column, columnIndex) => {
    const isSkipped = skippedColumns.includes(column.name);

    if (isSkipped) return;

    const value = sourceRow[columnIndex];
    const pendingValue = value === null ? null : cellToEditableText(value);

    next.set(editKey(targetRow, column.name), pendingValue);
  });

  return next;
}

export function removeRowEdits(
  edits: PendingEdits,
  removedRows: number[],
): Map<string, PendingValue> {
  const removed = new Set(removedRows);
  const next = new Map<string, PendingValue>();

  edits.forEach((value, key) => {
    const { rowIndex, columnName } = parseEditKey(key);
    const isRemoved = removed.has(rowIndex);

    if (isRemoved) return;

    const shift = removedRows.filter((row) => row < rowIndex).length;
    next.set(editKey(rowIndex - shift, columnName), value);
  });

  return next;
}

export function getEditedRowIndexes(edits: PendingEdits): Set<number> {
  return new Set([...edits.keys()].map((key) => parseEditKey(key).rowIndex));
}

export function countEditedRows(edits: PendingEdits): number {
  return getEditedRowIndexes(edits).size;
}

export type PasteCell = { rowIndex: number; columnIndex: number; value: string };

export function toPasteCells(
  text: string,
  bounds: SelectionBounds,
  rowCount: number,
  columnCount: number,
): PasteCell[] {
  const grid = text
    .replace(/\r?\n$/, "")
    .split(/\r?\n/)
    .map((line) => line.split("\t"));
  const isSingleValue = grid.length === 1 && grid[0].length === 1;

  if (isSingleValue) {
    const height = bounds.rowEnd - bounds.rowStart + 1;
    const width = bounds.columnEnd - bounds.columnStart + 1;

    return Array.from({ length: height * width }, (_, index) => ({
      rowIndex: bounds.rowStart + Math.floor(index / width),
      columnIndex: bounds.columnStart + (index % width),
      value: grid[0][0],
    }));
  }

  return grid.flatMap((line, rowOffset) =>
    line
      .map((value, columnOffset) => ({
        rowIndex: bounds.rowStart + rowOffset,
        columnIndex: bounds.columnStart + columnOffset,
        value,
      }))
      .filter((cell) => cell.rowIndex < rowCount && cell.columnIndex < columnCount),
  );
}
