import { toPasteCells } from "./tableChanges";
import { describe, expect, it } from "vitest";
import type { Column } from "@/types/generated/Column";
import {
  buildChangeSql,
  buildInsertSql,
  cloneRowEdits,
  removeRowEdits,
  toRowInserts,
  cellToEditableText,
  countEditedRows,
  editKey,
  parseEditKey,
  toRowChanges,
} from "./tableChanges";

const columns: Column[] = [
  { name: "id", typeName: "uuid" },
  { name: "owner_name", typeName: "varchar" },
];
const rows = [
  ["a1", "Ana"],
  ["b2", "Bia"],
];

describe("tableChanges", () => {
  it("builds and parses edit keys even when the column contains a colon", () => {
    const key = editKey(3, "we:ird");

    expect(parseEditKey(key)).toEqual({ rowIndex: 3, columnName: "we:ird" });
  });

  it("turns null and objects into editable text", () => {
    expect(cellToEditableText(null)).toBe("");
    expect(cellToEditableText(7)).toBe("7");
    expect(cellToEditableText({ a: 1 })).toBe('{"a":1}');
  });

  it("builds row changes keyed by the primary key", () => {
    const edits = new Map([[editKey(1, "owner_name"), "Beatriz"]]);

    expect(toRowChanges(edits, rows, columns, ["id"])).toEqual([
      { key: [{ column: "id", value: "b2" }], column: "owner_name", value: "Beatriz" },
    ]);
  });

  it("renders readable SQL and escapes quotes", () => {
    const changes = toRowChanges(new Map([[editKey(0, "owner_name"), "O'Neil"]]), rows, columns, [
      "id",
    ]);

    expect(buildChangeSql("bank_accounts", changes)).toEqual([
      "UPDATE bank_accounts SET owner_name = 'O''Neil' WHERE id = 'a1';",
    ]);
  });

  it("counts distinct edited rows", () => {
    const edits = new Map([
      [editKey(0, "owner_name"), "x"],
      [editKey(0, "id"), "y"],
      [editKey(1, "owner_name"), "z"],
    ]);

    expect(countEditedRows(edits)).toBe(2);
  });

  it("ignores edits of new rows when building updates", () => {
    const edits = new Map([[editKey(2, "owner_name"), "Nova"]]);

    expect(toRowChanges(edits, rows, columns, ["id"])).toEqual([]);
  });

  it("builds row changes that set a value to null", () => {
    const edits = new Map([[editKey(0, "owner_name"), null]]);
    const changes = toRowChanges(edits, rows, columns, ["id"]);

    expect(buildChangeSql("accounts", changes)).toEqual([
      "UPDATE accounts SET owner_name = NULL WHERE id = 'a1';",
    ]);
  });

  it("builds inserts only with the filled columns of each new row", () => {
    const edits = new Map<string, string | null>([
      [editKey(2, "owner_name"), "Caio"],
      [editKey(3, "id"), null],
    ]);

    expect(toRowInserts(edits, 2, 3, columns)).toEqual([
      { values: [{ column: "owner_name", value: "Caio" }] },
      { values: [{ column: "id", value: null }] },
      { values: [] },
    ]);
  });

  it("renders insert SQL with defaults for empty rows", () => {
    const inserts = [{ values: [{ column: "owner_name", value: "O'Neil" }] }, { values: [] }];

    expect(buildInsertSql("accounts", inserts)).toEqual([
      "INSERT INTO accounts (owner_name) VALUES ('O''Neil');",
      "INSERT INTO accounts DEFAULT VALUES;",
    ]);
    expect(buildInsertSql("accounts", [{ values: [] }], "mysql")).toEqual([
      "INSERT INTO accounts () VALUES ();",
    ]);
  });

  it("clones a row into pending edits skipping the primary key", () => {
    const next = cloneRowEdits(new Map(), ["b2", "Bia"], columns, 2, ["id"]);

    expect([...next.entries()]).toEqual([[editKey(2, "owner_name"), "Bia"]]);
  });

  it("removes rows and shifts the edits of the rows below", () => {
    const edits = new Map([
      [editKey(2, "owner_name"), "x"],
      [editKey(3, "owner_name"), "y"],
      [editKey(4, "owner_name"), "z"],
    ]);

    expect([...removeRowEdits(edits, [3]).entries()]).toEqual([
      [editKey(2, "owner_name"), "x"],
      [editKey(3, "owner_name"), "z"],
    ]);
  });
});

describe("toPasteCells", () => {
  const bounds = { rowStart: 1, rowEnd: 2, columnStart: 0, columnEnd: 0 };

  it("fills every selected cell with a single value", () => {
    expect(toPasteCells("a\n", bounds, 5, 2)).toEqual([
      { rowIndex: 1, columnIndex: 0, value: "a" },
      { rowIndex: 2, columnIndex: 0, value: "a" },
    ]);
  });

  it("spreads a block from the first selected cell and clips it to the table", () => {
    expect(toPasteCells("a\tb\tc\r\nd\te\tf", bounds, 2, 2)).toEqual([
      { rowIndex: 1, columnIndex: 0, value: "a" },
      { rowIndex: 1, columnIndex: 1, value: "b" },
    ]);
  });
});
