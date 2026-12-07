import { describe, expect, it } from "vitest";
import { functionDefinitionSql, quoteIdentifier, tokenizeSql } from "./sql";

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

describe("functionDefinitionSql", () => {
  it("filters by schema and function name, escaping quotes", () => {
    const sql = functionDefinitionSql("public", "o'brien");

    expect(sql).toContain("n.nspname = 'public'");
    expect(sql).toContain("p.proname = 'o''brien'");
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
