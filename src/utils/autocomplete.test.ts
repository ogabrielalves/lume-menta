import { describe, expect, it } from "vitest";
import { buildTableCompletions, findCompletions } from "./autocomplete";

const TABLES = buildTableCompletions(["users", "user_roles", "app_users", "Orders"], "postgresql");

function labelsFor(sql: string) {
  return findCompletions(sql, sql.length, TABLES)?.items.map((item) => item.label) ?? [];
}

describe("buildTableCompletions", () => {
  it("quotes names that need it", () => {
    const [mixedCase, reserved] = buildTableCompletions(["Orders", "user"], "postgresql");

    expect(mixedCase.insertText).toBe('"Orders"');
    expect(reserved.insertText).toBe('"user"');
  });

  it("keeps mixed case names unquoted on mysql", () => {
    expect(buildTableCompletions(["Orders"], "mysql")[0].insertText).toBe("Orders");
  });
});

describe("findCompletions", () => {
  it("lists prefix matches before the others", () => {
    expect(labelsFor("select * from use")).toEqual(["users", "user_roles", "app_users"]);
  });

  it("replaces the typed word, including an opening quote", () => {
    expect(findCompletions('from "Ord', 9, TABLES)?.start).toBe(5);
  });

  it("stays closed inside strings, comments and keywords", () => {
    expect(labelsFor("select 'use")).toEqual([]);
    expect(labelsFor("-- use")).toEqual([]);
    expect(labelsFor("select * from")).toEqual([]);
  });

  it("stays closed when the name is already complete", () => {
    expect(labelsFor("from users")).toEqual([]);
  });
});
