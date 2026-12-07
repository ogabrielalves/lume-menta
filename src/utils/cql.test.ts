import { describe, expect, it } from "vitest";
import { toCqlLiteral } from "./cql";

describe("toCqlLiteral", () => {
  it("leaves numbers, booleans and uuids unquoted", () => {
    expect(toCqlLiteral("42", "int")).toBe("42");
    expect(toCqlLiteral(true, "boolean")).toBe("true");
    expect(toCqlLiteral("550e8400-e29b-41d4-a716-446655440000", "uuid")).toBe(
      "550e8400-e29b-41d4-a716-446655440000",
    );
  });

  it("quotes text and anything that is not a plain literal", () => {
    expect(toCqlLiteral("d'agua", "text")).toBe("'d''agua'");
    expect(toCqlLiteral('{"a":1}', "text")).toBe(`'{"a":1}'`);
    expect(toCqlLiteral("1; DROP", "int")).toBe("'1; DROP'");
    expect(toCqlLiteral(null, "int")).toBe("NULL");
  });

  it("writes collections with CQL syntax", () => {
    expect(toCqlLiteral('["a"]', "set<text>")).toBe("{'a'}");
    expect(toCqlLiteral([1, 2], "frozen<list<int>>")).toBe("[1, 2]");
    expect(toCqlLiteral({ x: [1] }, "map<text, frozen<list<int>>>")).toBe("{'x': [1]}");
    expect(toCqlLiteral('[7,"sete"]', "tuple<int, text>")).toBe("(7, 'sete')");
    expect(toCqlLiteral('{"street":"A","number":1}', "address")).toBe("{street: 'A', number: 1}");
  });
});
