import { describe, expect, it } from "vitest";
import type { Column } from "@/types/generated/Column";
import {
  buildChangeSql,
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
});
