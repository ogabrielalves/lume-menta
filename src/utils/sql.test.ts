import { describe, expect, it } from "vitest";
import {
  dropTableSql,
  duplicateTableSql,
  formatSql,
  functionDefinitionSql,
  getDefaultSchema,
  quoteIdentifier,
  selectTopSql,
  tokenizeSql,
  truncateTableSql,
  triggerDefinitionSql,
  viewDefinitionSql,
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

describe("viewDefinitionSql", () => {
  it("builds the create view statement from postgres", () => {
    expect(viewDefinitionSql("public", "o'brien")).toBe(
      `SELECT 'CREATE OR REPLACE VIEW "public"."o''brien" AS' || chr(10) || pg_get_viewdef('"public"."o''brien"'::regclass, true) AS definition;`,
    );
  });

  it("reads the view definition from mysql", () => {
    const sql = viewDefinitionSql("shop", "active_users", "mysql");

    expect(sql).toContain("CREATE OR REPLACE VIEW `shop`.`active_users` AS");
    expect(sql).toContain("table_schema = 'shop' AND table_name = 'active_users'");
    expect(sql).toContain("AS CHAR CHARACTER SET utf8mb4) AS definition");
  });
});

describe("formatSql", () => {
  it("breaks a one-line view definition into clauses", () => {
    const sql =
      "CREATE OR REPLACE VIEW `v` AS\nselect `id`,`name` from `users` where (`active` = 1);";

    expect(formatSql(sql, "mysql")).toBe(
      [
        "CREATE OR REPLACE VIEW `v` AS",
        "SELECT",
        "  `id`,",
        "  `name`",
        "FROM",
        "  `users`",
        "WHERE",
        "  (`active` = 1);",
      ].join("\n"),
    );
  });

  it("returns the original text when it cannot be parsed", () => {
    expect(formatSql("SELECT 'unterminated", "postgresql")).toBe("SELECT 'unterminated");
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

describe("sqlite dialect", () => {
  it("always uses the main schema", () => {
    expect(getDefaultSchema("sqlite", "/data/app.db")).toBe("main");
  });

  it("empties tables with DELETE and duplicates with CREATE AS SELECT", () => {
    expect(truncateTableSql("main", "users", "sqlite")).toBe('DELETE FROM "main"."users"');
    expect(duplicateTableSql("main", "users", "users_copia", "sqlite")).toEqual([
      'CREATE TABLE "main"."users_copia" AS SELECT * FROM "main"."users"',
    ]);
  });

  it("reads trigger and view definitions from sqlite_master", () => {
    expect(triggerDefinitionSql("main", "audit", "sqlite")).toContain("sqlite_master");
    expect(viewDefinitionSql("main", "v", "sqlite")).toContain("type = 'view'");
  });
});

describe("mongodb dialect", () => {
  it("uses the connected database as the schema", () => {
    expect(getDefaultSchema("mongodb", "shop")).toBe("shop");
  });

  it("builds shell commands for collection actions", () => {
    expect(selectTopSql("shop", "users", "mongodb")).toBe(
      'db.getCollection("users").find({}).limit(100)',
    );
    expect(truncateTableSql("shop", "users", "mongodb")).toBe(
      'db.getCollection("users").deleteMany({})',
    );
    expect(dropTableSql("shop", "users", "mongodb")).toBe('{"drop":"users"}');
  });

  it("keeps the SQL statements for relational engines", () => {
    expect(selectTopSql("public", "users", "postgresql")).toBe(
      'SELECT *\nFROM "public"."users"\nLIMIT 100;',
    );
    expect(dropTableSql("shop", "users", "mysql")).toBe("DROP TABLE `shop`.`users`");
  });
});
