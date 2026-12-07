import { describe, expect, it } from "vitest";
import {
  describeSelectedRows,
  describeSelection,
  getSelectionBounds,
  isCellInBounds,
  sliceSelection,
} from "./selection";
import { createTranslator } from "./translate";
import type { TableSelection } from "./selection";

const columns = [
  { name: "a", typeName: "text" },
  { name: "b", typeName: "text" },
  { name: "c", typeName: "text" },
];
const rows = [
  ["1", "2", "3"],
  ["4", "5", "6"],
  ["7", "8", "9"],
];

function selection(mode: TableSelection["mode"], from: [number, number], to: [number, number]) {
  return {
    mode,
    anchor: { row: from[0], column: from[1] },
    focus: { row: to[0], column: to[1] },
  } satisfies TableSelection;
}

describe("selection", () => {
  it("normalizes a cell range dragged backwards", () => {
    const bounds = getSelectionBounds(selection("cells", [2, 2], [1, 0]), 3, 3);

    expect(bounds).toEqual({ rowStart: 1, rowEnd: 2, columnStart: 0, columnEnd: 2 });
  });

  it("expands row mode to every column and column mode to every row", () => {
    const rowBounds = getSelectionBounds(selection("rows", [1, 2], [2, 0]), 3, 3);
    const columnBounds = getSelectionBounds(selection("columns", [0, 1], [2, 2]), 3, 3);

    expect(rowBounds).toEqual({ rowStart: 1, rowEnd: 2, columnStart: 0, columnEnd: 2 });
    expect(columnBounds).toEqual({ rowStart: 0, rowEnd: 2, columnStart: 1, columnEnd: 2 });
  });

  it("checks whether a cell is inside the bounds", () => {
    const bounds = { rowStart: 0, rowEnd: 1, columnStart: 1, columnEnd: 2 };

    expect(isCellInBounds(bounds, 1, 2)).toBe(true);
    expect(isCellInBounds(bounds, 2, 1)).toBe(false);
    expect(isCellInBounds(bounds, 0, 0)).toBe(false);
  });

  it("slices the selected rectangle", () => {
    const bounds = { rowStart: 1, rowEnd: 2, columnStart: 1, columnEnd: 2 };
    const slice = sliceSelection(columns, rows, bounds);

    expect(slice.columns.map((column) => column.name)).toEqual(["b", "c"]);
    expect(slice.rows).toEqual([
      ["5", "6"],
      ["8", "9"],
    ]);
  });

  it("describes the selection in Portuguese", () => {
    const bounds = { rowStart: 0, rowEnd: 1, columnStart: 0, columnEnd: 2 };

    expect(describeSelection("rows", bounds)).toBe("2 linhas");
    expect(describeSelection("columns", bounds)).toBe("3 colunas");
    expect(describeSelection("cells", bounds)).toBe("6 células");
  });
});

describe("selection labels in English", () => {
  it("uses English nouns", () => {
    const t = createTranslator("en");
    const bounds = { rowStart: 0, rowEnd: 1, columnStart: 0, columnEnd: 2 };

    expect(describeSelection("rows", bounds, t)).toBe("2 rows");
    expect(describeSelection("cells", bounds, t)).toBe("6 cells");
    expect(describeSelectedRows(bounds, t)).toBe("Rows 1–2");
  });
});
