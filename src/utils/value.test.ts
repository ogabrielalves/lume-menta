import { describe, expect, it } from "vitest";
import { cellToText, coerceCellValue } from "./value";

describe("coerceCellValue", () => {
  it("converts numeric text only when it round-trips", () => {
    expect(coerceCellValue("42", "int4")).toBe(42);
    expect(coerceCellValue("3.5", "float8")).toBe(3.5);
    expect(coerceCellValue("007", "int4")).toBe("007");
  });

  it("converts booleans", () => {
    expect(coerceCellValue("t", "bool")).toBe(true);
    expect(coerceCellValue("false", "bool")).toBe(false);
  });

  it("parses json columns and keeps invalid json as text", () => {
    expect(coerceCellValue('{"a":1}', "jsonb")).toEqual({ a: 1 });
    expect(coerceCellValue("{oops", "json")).toBe("{oops");
  });

  it("keeps plain text and non-text values untouched", () => {
    expect(coerceCellValue("abc", "varchar")).toBe("abc");
    expect(coerceCellValue(null, "int4")).toBeNull();
    expect(coerceCellValue(7, "int4")).toBe(7);
  });
});

describe("cellToText", () => {
  it("renders null as empty and objects as json", () => {
    expect(cellToText(null)).toBe("");
    expect(cellToText({ a: 1 })).toBe('{"a":1}');
    expect(cellToText(5)).toBe("5");
  });
});
