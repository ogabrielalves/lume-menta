import { executeQuery } from "./queryService";
import type { Diagram } from "@/types/generated/Diagram";
import type { QueryResult } from "@/types/generated/QueryResult";
import type { RowChange } from "@/types/generated/RowChange";
import type { RowInsert } from "@/types/generated/RowInsert";
import type { RowKey } from "@/types/generated/RowKey";
import type { SchemaObject } from "@/types/generated/SchemaObject";
import type { TableFilter } from "@/types/generated/TableFilter";
import type { TableSort } from "@/types/generated/TableSort";
import type { TableStructure } from "@/types/generated/TableStructure";
import { invokeCommand } from "./tauri";

const LIST_DATABASES_SQL =
  "select cast(schema_name as char) from information_schema.schemata order by schema_name";

export async function listDatabases(sessionId: string): Promise<string[]> {
  const result = await executeQuery(sessionId, crypto.randomUUID(), LIST_DATABASES_SQL);

  return result.rows.map((row) => String(row[0]));
}

export function listObjects(sessionId: string, schema: string): Promise<SchemaObject[]> {
  return invokeCommand("list_objects", { sessionId, schema });
}

export function fetchTableRows(
  sessionId: string,
  schema: string,
  table: string,
  filter: TableFilter | null,
  sort: TableSort | null,
  limit: number,
  offset: number,
): Promise<QueryResult> {
  return invokeCommand("fetch_table_rows", {
    sessionId,
    schema,
    table,
    filter,
    sort,
    limit,
    offset,
  });
}

export function describeTable(
  sessionId: string,
  schema: string,
  table: string,
): Promise<TableStructure> {
  return invokeCommand("describe_table", { sessionId, schema, table });
}

export function getTableDdl(sessionId: string, schema: string, table: string): Promise<string> {
  return invokeCommand("get_table_ddl", { sessionId, schema, table });
}

export function getDiagram(sessionId: string, schema: string, table: string): Promise<Diagram> {
  return invokeCommand("get_diagram", { sessionId, schema, table });
}

export function applyTableChanges(
  sessionId: string,
  schema: string,
  table: string,
  changes: RowChange[],
  inserts: RowInsert[],
): Promise<number> {
  return invokeCommand("apply_table_changes", { sessionId, schema, table, changes, inserts });
}

export function deleteTableRows(
  sessionId: string,
  schema: string,
  table: string,
  rows: RowKey[],
): Promise<number> {
  return invokeCommand("delete_table_rows", { sessionId, schema, table, rows });
}

export function countTableRows(
  sessionId: string,
  schema: string,
  table: string,
  filter: TableFilter | null,
): Promise<number> {
  return invokeCommand("count_table_rows", { sessionId, schema, table, filter });
}
