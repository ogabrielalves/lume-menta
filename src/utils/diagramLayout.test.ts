import { describe, expect, it } from "vitest";
import type { Diagram } from "@/types/generated/Diagram";
import { DIAGRAM_CARD_WIDTH, layoutDiagram } from "./diagramLayout";

const table = (name: string, columns: string[]) => ({
  name,
  columns: columns.map((column) => ({
    name: column,
    typeName: "uuid",
    isPrimary: column === "id",
    isForeign: column.endsWith("_id"),
  })),
});

const diagram: Diagram = {
  focusTable: "orders",
  tables: [
    table("orders", ["id", "user_id"]),
    table("users", ["id"]),
    table("items", ["id", "order_id"]),
  ],
  relations: [
    {
      name: "fk_user",
      fromTable: "orders",
      fromColumn: "user_id",
      toTable: "users",
      toColumn: "id",
    },
    {
      name: "fk_order",
      fromTable: "items",
      fromColumn: "order_id",
      toTable: "orders",
      toColumn: "id",
    },
  ],
};

describe("layoutDiagram", () => {
  it("places referenced tables left, the focus in the middle and referencing tables right", () => {
    const layout = layoutDiagram(diagram);
    const x = (name: string) => layout.tables.find((placed) => placed.table.name === name)?.x ?? -1;

    expect(x("users")).toBeLessThan(x("orders"));
    expect(x("orders")).toBeLessThan(x("items"));
  });

  it("creates one edge per relation, pointing at the parent", () => {
    const layout = layoutDiagram(diagram);

    expect(layout.edges).toHaveLength(2);
    expect(layout.edges.every((edge) => edge.isParentOnLeft)).toBe(true);
    expect(layout.width).toBeGreaterThan(DIAGRAM_CARD_WIDTH * 3);
  });

  it("collapses to a single column when there are no relations", () => {
    const layout = layoutDiagram({
      focusTable: "orders",
      tables: [table("orders", ["id"])],
      relations: [],
    });

    expect(layout.edges).toHaveLength(0);
    expect(layout.tables).toHaveLength(1);
  });
});
