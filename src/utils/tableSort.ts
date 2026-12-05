import type { TableSort } from "@/types/generated/TableSort";

export function getNextSort(current: TableSort | null, column: string): TableSort | null {
  const isOtherColumn = current === null || current.column !== column;

  if (isOtherColumn) return { column, isDescending: false };
  if (!current.isDescending) return { column, isDescending: true };

  return null;
}
