import type { Diagram } from "@/types/generated/Diagram";
import type { DiagramTable } from "@/types/generated/DiagramTable";

export const DIAGRAM_CARD_WIDTH = 320;
export const DIAGRAM_HEADER_HEIGHT = 52;
export const DIAGRAM_ROW_HEIGHT = 36;
const COLUMN_GAP = 150;
const ROW_GAP = 40;
const PADDING = 56;
const CURVE_OFFSET = 60;

export type PlacedTable = { table: DiagramTable; x: number; y: number };

export type DiagramEdge = {
  id: string;
  label: string;
  childX: number;
  childY: number;
  parentX: number;
  parentY: number;
  curveOffset: number;
  isParentOnLeft: boolean;
};

export type DiagramLayout = {
  tables: PlacedTable[];
  edges: DiagramEdge[];
  width: number;
  height: number;
};

function tableHeight(table: DiagramTable): number {
  return DIAGRAM_HEADER_HEIGHT + DIAGRAM_ROW_HEIGHT * table.columns.length;
}

function columnCenterY(placed: PlacedTable, columnName: string): number {
  const columnIndex = Math.max(
    placed.table.columns.findIndex((column) => column.name === columnName),
    0,
  );
  return (
    placed.y + DIAGRAM_HEADER_HEIGHT + columnIndex * DIAGRAM_ROW_HEIGHT + DIAGRAM_ROW_HEIGHT / 2
  );
}

export function layoutDiagram(diagram: Diagram): DiagramLayout {
  const referencedNames = new Set(
    diagram.relations
      .filter((relation) => relation.fromTable === diagram.focusTable)
      .map((relation) => relation.toTable),
  );
  const others = diagram.tables.filter((table) => table.name !== diagram.focusTable);
  const focus = diagram.tables.filter((table) => table.name === diagram.focusTable);
  const left = others.filter((table) => referencedNames.has(table.name));
  const right = others.filter((table) => !referencedNames.has(table.name));
  const groups = [left, focus, right].filter((group) => group.length > 0);

  const groupHeights = groups.map(
    (group) =>
      group.reduce((sum, table) => sum + tableHeight(table), 0) + ROW_GAP * (group.length - 1),
  );
  const contentHeight = Math.max(...groupHeights, 0);
  const height = contentHeight + PADDING * 2;
  const width = PADDING * 2 + groups.length * DIAGRAM_CARD_WIDTH + (groups.length - 1) * COLUMN_GAP;

  const placedByName = new Map<string, PlacedTable>();

  groups.forEach((group, groupIndex) => {
    let y = PADDING + (contentHeight - groupHeights[groupIndex]) / 2;

    for (const table of group) {
      const x = PADDING + groupIndex * (DIAGRAM_CARD_WIDTH + COLUMN_GAP);
      placedByName.set(table.name, { table, x, y });
      y += tableHeight(table) + ROW_GAP;
    }
  });

  const edges = diagram.relations.flatMap((relation, index): DiagramEdge[] => {
    const child = placedByName.get(relation.fromTable);
    const parent = placedByName.get(relation.toTable);
    const isMissingTable = !child || !parent;

    if (isMissingTable) return [];

    const isSameColumn = child.x === parent.x;

    if (isSameColumn) return [];

    const isParentOnLeft = parent.x < child.x;
    const direction = isParentOnLeft ? -1 : 1;

    return [
      {
        id: `${relation.name}-${relation.fromColumn}-${index}`,
        label: `${relation.fromColumn} → ${relation.toTable}.${relation.toColumn}`,
        childX: isParentOnLeft ? child.x : child.x + DIAGRAM_CARD_WIDTH,
        childY: columnCenterY(child, relation.fromColumn),
        parentX: isParentOnLeft ? parent.x + DIAGRAM_CARD_WIDTH : parent.x,
        parentY: columnCenterY(parent, relation.toColumn),
        curveOffset: direction * CURVE_OFFSET,
        isParentOnLeft,
      },
    ];
  });

  return { tables: [...placedByName.values()], edges, width, height };
}
