import { describe, expect, it } from "vitest";
import type { Column } from "@/types/generated/Column";
import { toCsv, toInsertSql, toJson, toMarkdown } from "./export";

const columns: Column[] = [
  { name: "id", typeName: "int4" },
  { name: "note", typeName: "text" },
];

describe("toCsv", () => {
  it("writes a header, escapes special characters and leaves null empty", () => {
    const csv = toCsv(columns, [
      ["1", 'say "hi", ok'],
      ["2", null],
    ]);

    expect(csv).toBe('id,note\n1,"say ""hi"", ok"\n2,');
  });
});

describe("toJson", () => {
  it("coerces values by column type", () => {
    const json = JSON.parse(toJson(columns, [["7", "text"]]));

    expect(json).toEqual([{ id: 7, note: "text" }]);
  });
});

describe("toMarkdown and toInsertSql", () => {
  const sampleColumns = [
    { name: "id", typeName: "int4" },
    { name: "note", typeName: "text" },
  ];

  it("builds a markdown table and escapes pipes", () => {
    const rows = [
      ["1", "a|b"],
      ["2", null],
    ];

    expect(toMarkdown(sampleColumns, rows)).toBe(
      ["| id | note |", "| --- | --- |", "| 1 | a\\|b |", "| 2 |  |"].join("\n"),
    );
  });

  it("builds insert statements with typed literals", () => {
    const rows = [
      ["1", "it's"],
      ["2", null],
    ];

    expect(toInsertSql("t", sampleColumns, rows)).toBe(
      [
        `INSERT INTO "t" ("id", "note") VALUES (1, 'it''s');`,
        `INSERT INTO "t" ("id", "note") VALUES (2, NULL);`,
      ].join("\n"),
    );
  });
});
