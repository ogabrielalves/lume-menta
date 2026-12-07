import type { ContextMenuEntry } from "@/components/organisms/ContextMenu";
import type { Translate } from "@/utils/translate";

export function buildColumnNameEntries(names: string[], t: Translate): ContextMenuEntry[] {
  const isSingleColumn = names.length === 1;
  const label = isSingleColumn ? t("columnNames.copyOne") : t("columnNames.copyOther");

  return [{ id: "copyColumnNames", label, icon: "copy" }, "separator"];
}
