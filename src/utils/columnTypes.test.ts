import { describe, expect, it } from "vitest";
import { getTypeKind } from "./columnTypes";

describe("getTypeKind", () => {
  it("groups postgres types into glyph kinds", () => {
    expect(getTypeKind("int8")).toBe("int");
    expect(getTypeKind("numeric")).toBe("num");
    expect(getTypeKind("timestamptz")).toBe("ts");
    expect(getTypeKind("bool")).toBe("bool");
    expect(getTypeKind("jsonb")).toBe("json");
    expect(getTypeKind("uuid")).toBe("uuid");
    expect(getTypeKind("money")).toBe("money");
  });

  it("falls back to text", () => {
    expect(getTypeKind("varchar")).toBe("text");
    expect(getTypeKind("citext")).toBe("text");
  });
});
