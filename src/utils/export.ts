import type { Column } from "@/types/generated/Column";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { toCqlLiteral } from "./cql";
import { isCassandra, quoteIdentifier } from "./sql";
import { cellToText, coerceCellValue } from "./value";

const CSV_SPECIAL_CHARACTERS = /[",\n\r;]/;

function escapeCsvField(field: string): string {
  const needsQuotes = CSV_SPECIAL_CHARACTERS.test(field);
  return needsQuotes ? `"${field.replace(/"/g, '""')}"` : field;
}

export function toCsv(columns: Column[], rows: JsonValue[][]): string {
  const header = columns.map((column) => escapeCsvField(column.name)).join(",");
  const lines = rows.map((row) => row.map((cell) => escapeCsvField(cellToText(cell))).join(","));
  return [header, ...lines].join("\n");
}

export function rowToObject(columns: Column[], row: JsonValue[]): Record<string, JsonValue> {
  return Object.fromEntries(
    columns.map((column, index) => [column.name, coerceCellValue(row[index], column.typeName)]),
  );
}

export function toJsonData(
  columns: Column[],
  rows: JsonValue[][],
): Record<string, JsonValue> | Record<string, JsonValue>[] | null {
  const records = rows.map((row) => rowToObject(columns, row));
  const isSingleRow = records.length === 1;

  if (isSingleRow) return records[0];

  return records.length > 0 ? records : null;
}

export function toJson(columns: Column[], rows: JsonValue[][]): string {
  return JSON.stringify(
    rows.map((row) => rowToObject(columns, row)),
    null,
    2,
  );
}

function escapeMarkdownCell(text: string): string {
  return text.replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
}

export function toPlainText(rows: JsonValue[][]): string {
  return rows
    .map((row) => row.map((cell) => cellToText(cell)).join(String.fromCharCode(9)))
    .join(String.fromCharCode(10));
}

export function toMarkdown(columns: Column[], rows: JsonValue[][]): string {
  const header = `| ${columns.map((column) => escapeMarkdownCell(column.name)).join(" | ")} |`;
  const separator = `| ${columns.map(() => "---").join(" | ")} |`;
  const lines = rows.map(
    (row) => `| ${row.map((cell) => escapeMarkdownCell(cellToText(cell))).join(" | ")} |`,
  );

  return [header, separator, ...lines].join("\n");
}

function toSqlLiteral(value: JsonValue): string {
  const isNull = value === null;
  const isNumber = typeof value === "number";
  const isBoolean = typeof value === "boolean";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);

  if (isNull) return "NULL";
  if (isNumber) return text;
  if (isBoolean) return value ? "TRUE" : "FALSE";
  return `'${text.replace(/'/g, "''")}'`;
}

export function toInsertSql(
  table: string,
  columns: Column[],
  rows: JsonValue[][],
  engine = "postgresql",
): string {
  const columnList = columns.map((column) => quoteIdentifier(column.name, engine)).join(", ");

  return rows
    .map((row) => {
      const values = row
        .map((cell, index) => {
          const { typeName } = columns[index];

          return isCassandra(engine)
            ? toCqlLiteral(cell, typeName)
            : toSqlLiteral(coerceCellValue(cell, typeName));
        })
        .join(", ");

      return `INSERT INTO ${quoteIdentifier(table, engine)} (${columnList}) VALUES (${values});`;
    })
    .join("\n");
}

export function downloadTextFile(fileName: string, content: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
