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

export function quoteIdentifier(identifier: string): string {
  return `"${identifier.replace(/"/g, '""')}"`;
}

export function functionDefinitionSql(schema: string, name: string): string {
  const schemaLiteral = `'${schema.replace(/'/g, "''")}'`;
  const nameLiteral = `'${name.replace(/'/g, "''")}'`;

  return [
    "SELECT pg_get_functiondef(p.oid) AS definition",
    "FROM pg_proc p",
    "JOIN pg_namespace n ON n.oid = p.pronamespace",
    `WHERE n.nspname = ${schemaLiteral} AND p.proname = ${nameLiteral};`,
  ].join("\n");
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
