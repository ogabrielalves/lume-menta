import { quoteIdentifier } from "./sql";
import type { Column } from "@/types/generated/Column";
import type { RowKey } from "@/types/generated/RowKey";
import type { RowChange } from "@/types/generated/RowChange";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";

export type PendingEdits = ReadonlyMap<string, string>;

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

  return [...edits.entries()].map(([key, value]) => {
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

export function buildChangeSql(
  table: string,
  changes: RowChange[],
  engine = "postgresql",
): string[] {
  return changes.map((change) => {
    const conditions = change.key
      .map((key) => `${formatIdentifier(key.column, engine)} = ${formatLiteral(key.value)}`)
      .join(" AND ");
    const value = change.value === null ? "NULL" : formatLiteral(change.value);

    return `UPDATE ${formatIdentifier(table, engine)} SET ${formatIdentifier(change.column, engine)} = ${value} WHERE ${conditions};`;
  });
}

export function getEditedRowIndexes(edits: PendingEdits): Set<number> {
  return new Set([...edits.keys()].map((key) => parseEditKey(key).rowIndex));
}

export function countEditedRows(edits: PendingEdits): number {
  return getEditedRowIndexes(edits).size;
}
