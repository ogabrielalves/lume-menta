import { describe, expect, it } from "vitest";
import {
  duplicateTableSql,
  functionDefinitionSql,
  getDefaultSchema,
  quoteIdentifier,
  tokenizeSql,
  triggerDefinitionSql,
} from "./sql";

const kindsOf = (sql: string) =>
  tokenizeSql(sql)
    .filter((token) => token.text.trim() !== "")
    .map((token) => [token.text, token.kind]);

describe("quoteIdentifier", () => {
  it("wraps in quotes and escapes embedded quotes", () => {
    expect(quoteIdentifier("users")).toBe('"users"');
    expect(quoteIdentifier('we"ird')).toBe('"we""ird"');
  });
});

describe("mysql dialect", () => {
  it("quotes identifiers with backticks", () => {
    expect(quoteIdentifier("users", "mysql")).toBe("`users`");
    expect(quoteIdentifier("we`ird", "mysql")).toBe("`we``ird`");
  });

  it("uses the connected database as the schema", () => {
    expect(getDefaultSchema("mysql", "shop")).toBe("shop");
    expect(getDefaultSchema("postgresql", "shop")).toBe("public");
  });

  it("duplicates a table with the right statements per engine", () => {
    expect(duplicateTableSql("shop", "users", "users_copia", "mysql")).toEqual([
      "CREATE TABLE `shop`.`users_copia` LIKE `shop`.`users`",
      "INSERT INTO `shop`.`users_copia` SELECT * FROM `shop`.`users`",
    ]);
    expect(duplicateTableSql("public", "users", "users_copia", "postgresql")).toEqual([
      'CREATE TABLE "public"."users_copia" AS TABLE "public"."users"',
    ]);
  });

  it("reads routine and trigger definitions from mysql", () => {
    expect(functionDefinitionSql("shop", "double_it", "mysql")).toContain(
      "information_schema.routines",
    );
    expect(triggerDefinitionSql("shop", "audit", "mysql")).toBe(
      "SHOW CREATE TRIGGER `shop`.`audit`;",
    );
  });
});

describe("functionDefinitionSql", () => {
  it("filters by schema and function name, escaping quotes", () => {
    const sql = functionDefinitionSql("public", "o'brien");

    expect(sql).toContain("n.nspname = 'public'");
    expect(sql).toContain("p.proname = 'o''brien'");
  });
});

describe("triggerDefinitionSql", () => {
  it("filters by schema and trigger name, escaping quotes", () => {
    const sql = triggerDefinitionSql("public", "o'brien");

    expect(sql).toContain("n.nspname = 'public'");
    expect(sql).toContain("t.tgname = 'o''brien'");
  });
});

describe("tokenizeSql", () => {
  it("classifies keywords, functions, strings and numbers", () => {
    expect(kindsOf("SELECT LOWER(name) FROM t WHERE id = 10 AND x = 'a''b'")).toEqual([
      ["SELECT", "keyword"],
      ["LOWER", "function"],
      ["(", "plain"],
      ["name", "plain"],
      [")", "plain"],
      ["FROM", "keyword"],
      ["t", "plain"],
      ["WHERE", "keyword"],
      ["id", "plain"],
      ["=", "plain"],
      ["10", "number"],
      ["AND", "keyword"],
      ["x", "plain"],
      ["=", "plain"],
      ["'a''b'", "string"],
    ]);
  });

  it("recognizes line and block comments", () => {
    expect(kindsOf("-- note\nselect 1 /* tail */")).toEqual([
      ["-- note", "comment"],
      ["select", "keyword"],
      ["1", "number"],
      ["/* tail */", "comment"],
    ]);
  });

  it("keeps the original text when tokens are joined", () => {
    const sql = 'select \'unterminated\nfrom "Tbl";';
    expect(
      tokenizeSql(sql)
        .map((token) => token.text)
        .join(""),
    ).toBe(sql);
  });
});
