import { formatDialect, mysql, postgresql, sqlite } from "sql-formatter";
import { DEFAULT_SCHEMA } from "./constants";

export type SqlTokenKind = "plain" | "keyword" | "function" | "string" | "number" | "comment";
export type SqlToken = { text: string; kind: SqlTokenKind };

const SQL_KEYWORDS = new Set(
  (
    "select from where and or not in is null as join left right inner outer full cross on group by " +
    "order having limit offset insert into values update set delete create table alter drop " +
    "truncate index distinct union all case when then else end like ilike between exists with " +
    "returning asc desc using primary key foreign references default true false cascade rename " +
    "to add column if only over partition explain analyze"
  ).split(" "),
);

const TOKEN_PATTERN =
  /(--[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|('(?:[^']|'')*'?)|("(?:[^"]|"")*"?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_][A-Za-z0-9_]*)|(\s+|.)/g;

const MYSQL_ENGINE = "mysql";
const CASSANDRA_ENGINE = "cassandra";
const SQLITE_ENGINE = "sqlite";
const MONGODB_ENGINE = "mongodb";
const SQLITE_SCHEMA = "main";

export function isMysql(engine: string): boolean {
  return engine === MYSQL_ENGINE;
}

export function isSqlite(engine: string): boolean {
  return engine === SQLITE_ENGINE;
}

export function isMongo(engine: string): boolean {
  return engine === MONGODB_ENGINE;
}

export function isCassandra(engine: string): boolean {
  return engine === CASSANDRA_ENGINE;
}

export function isSqlKeyword(word: string): boolean {
  return SQL_KEYWORDS.has(word.toLowerCase());
}

export function getDefaultSchema(engine: string, database: string): string {
  if (isSqlite(engine)) return SQLITE_SCHEMA;

  const isSchemaTheDatabase = isMysql(engine) || isCassandra(engine) || isMongo(engine);

  return isSchemaTheDatabase ? database : DEFAULT_SCHEMA;
}

function mongoCollection(table: string): string {
  return `db.getCollection(${JSON.stringify(table)})`;
}

function qualifiedTable(schema: string, table: string, engine: string): string {
  return `${quoteIdentifier(schema, engine)}.${quoteIdentifier(table, engine)}`;
}

export function selectTopSql(schema: string, table: string, engine: string): string {
  if (isMongo(engine)) return `${mongoCollection(table)}.find({}).limit(100)`;

  return `SELECT *\nFROM ${qualifiedTable(schema, table, engine)}\nLIMIT 100;`;
}

export function renameTableSql(
  schema: string,
  table: string,
  newName: string,
  engine: string,
): string {
  return `ALTER TABLE ${qualifiedTable(schema, table, engine)} RENAME TO ${quoteIdentifier(newName, engine)}`;
}

export function truncateTableSql(schema: string, table: string, engine: string): string {
  if (isMongo(engine)) return `${mongoCollection(table)}.deleteMany({})`;

  const name = qualifiedTable(schema, table, engine);

  return isSqlite(engine) ? `DELETE FROM ${name}` : `TRUNCATE TABLE ${name}`;
}

export function dropTableSql(schema: string, table: string, engine: string): string {
  if (isMongo(engine)) return JSON.stringify({ drop: table });

  return `DROP TABLE ${qualifiedTable(schema, table, engine)}`;
}

export function quoteIdentifier(identifier: string, engine = "postgresql"): string {
  if (isMysql(engine)) return `\`${identifier.replace(/`/g, "``")}\``;

  return `"${identifier.replace(/"/g, '""')}"`;
}

function quoteLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function duplicateTableSql(
  schema: string,
  table: string,
  copyName: string,
  engine: string,
): string[] {
  const source = qualifiedTable(schema, table, engine);
  const copy = qualifiedTable(schema, copyName, engine);

  if (isSqlite(engine)) return [`CREATE TABLE ${copy} AS SELECT * FROM ${source}`];

  if (isMysql(engine)) {
    return [`CREATE TABLE ${copy} LIKE ${source}`, `INSERT INTO ${copy} SELECT * FROM ${source}`];
  }

  return [`CREATE TABLE ${copy} AS TABLE ${source}`];
}

export function functionDefinitionSql(schema: string, name: string, engine = "postgresql"): string {
  const schemaLiteral = quoteLiteral(schema);
  const nameLiteral = quoteLiteral(name);

  if (isCassandra(engine)) {
    return [
      "SELECT function_name, argument_names, argument_types, return_type, language, body",
      "FROM system_schema.functions",
      `WHERE keyspace_name = ${schemaLiteral} AND function_name = ${nameLiteral};`,
    ].join("\n");
  }

  if (isMysql(engine)) {
    return [
      "SELECT routine_type, routine_name, routine_definition AS definition",
      "FROM information_schema.routines",
      `WHERE routine_schema = ${schemaLiteral} AND routine_name = ${nameLiteral};`,
    ].join("\n");
  }

  return [
    "SELECT pg_get_functiondef(p.oid) AS definition",
    "FROM pg_proc p",
    "JOIN pg_namespace n ON n.oid = p.pronamespace",
    `WHERE n.nspname = ${schemaLiteral} AND p.proname = ${nameLiteral};`,
  ].join("\n");
}

export function triggerDefinitionSql(schema: string, name: string, engine = "postgresql"): string {
  const schemaLiteral = quoteLiteral(schema);
  const nameLiteral = quoteLiteral(name);

  if (isCassandra(engine)) {
    return [
      "SELECT table_name, trigger_name, options",
      "FROM system_schema.triggers",
      `WHERE keyspace_name = ${schemaLiteral} AND trigger_name = ${nameLiteral} ALLOW FILTERING;`,
    ].join("\n");
  }

  if (isSqlite(engine)) {
    return `SELECT sql AS definition FROM sqlite_master WHERE type = 'trigger' AND name = ${nameLiteral};`;
  }

  if (isMysql(engine)) {
    return `SHOW CREATE TRIGGER ${quoteIdentifier(schema, engine)}.${quoteIdentifier(name, engine)};`;
  }

  return [
    "SELECT c.relname AS table_name, pg_get_triggerdef(t.oid) AS definition",
    "FROM pg_trigger t",
    "JOIN pg_class c ON c.oid = t.tgrelid",
    "JOIN pg_namespace n ON n.oid = c.relnamespace",
    `WHERE n.nspname = ${schemaLiteral} AND t.tgname = ${nameLiteral} AND NOT t.tgisinternal;`,
  ].join("\n");
}

export function viewDefinitionSql(schema: string, name: string, engine = "postgresql"): string {
  const qualifiedName = `${quoteIdentifier(schema, engine)}.${quoteIdentifier(name, engine)}`;
  const header = quoteLiteral(`CREATE OR REPLACE VIEW ${qualifiedName} AS`);

  if (isSqlite(engine)) {
    return `SELECT sql || ';' AS definition FROM sqlite_master WHERE type = 'view' AND name = ${quoteLiteral(name)};`;
  }

  if (isMysql(engine)) {
    return [
      `SELECT CAST(CONCAT(${header}, CHAR(10), view_definition, ';') AS CHAR CHARACTER SET utf8mb4) AS definition`,
      "FROM information_schema.views",
      `WHERE table_schema = ${quoteLiteral(schema)} AND table_name = ${quoteLiteral(name)};`,
    ].join("\n");
  }

  return `SELECT ${header} || chr(10) || pg_get_viewdef(${quoteLiteral(qualifiedName)}::regclass, true) AS definition;`;
}

export function formatSql(sql: string, engine = "postgresql"): string {
  const dialect = isMysql(engine) ? mysql : isSqlite(engine) ? sqlite : postgresql;

  try {
    return formatDialect(sql, { dialect, keywordCase: "upper" });
  } catch {
    return sql;
  }
}

export function tokenizeSql(sql: string): SqlToken[] {
  const tokens: SqlToken[] = [];

  for (const match of sql.matchAll(TOKEN_PATTERN)) {
    const [text, comment, string, , number, word] = match;
    const nextCharacter = sql[(match.index ?? 0) + text.length];

    if (comment) {
      tokens.push({ text, kind: "comment" });
    } else if (string) {
      tokens.push({ text, kind: "string" });
    } else if (number) {
      tokens.push({ text, kind: "number" });
    } else if (word) {
      const isKeyword = SQL_KEYWORDS.has(word.toLowerCase());
      const isFunctionCall = nextCharacter === "(";
      tokens.push({ text, kind: isKeyword ? "keyword" : isFunctionCall ? "function" : "plain" });
    } else {
      tokens.push({ text, kind: "plain" });
    }
  }

  return tokens;
}
