import type { ContextMenuEntry } from "@/components/organisms/ContextMenu";
import type { Translate } from "@/utils/translate";
import { isCassandra, isMongo } from "@/utils/sql";

export type TableMenuAction =
  | "data"
  | "structure"
  | "diagram"
  | "export"
  | "copy"
  | "hide"
  | "create"
  | "createView"
  | "selectTop"
  | "rename"
  | "duplicate"
  | "truncate"
  | "drop";

export function buildViewMenuEntries(t: Translate): ContextMenuEntry[] {
  return [
    { id: "data", label: t("tableMenu.data"), icon: "table" },
    { id: "structure", label: t("tableMenu.structure"), icon: "list" },
    "separator",
    { id: "copy", label: t("tableMenu.copyName"), icon: "copy" },
    { id: "hide", label: t("tableMenu.hide"), icon: "eyeOff" },
    "separator",
    { id: "createView", label: "SQL: Create", isMono: true },
    { id: "selectTop", label: "SQL: Select Top", isMono: true },
  ];
}

export function buildTableMenuEntries(t: Translate, engine: string): ContextMenuEntry[] {
  const hasSchemaActions = !isCassandra(engine) && !isMongo(engine);
  const schemaEntries: ContextMenuEntry[] = !hasSchemaActions
    ? []
    : [
        "separator",
        { id: "rename", label: t("tableAction.rename"), icon: "pencil" },
        { id: "duplicate", label: t("tableMenu.duplicate"), icon: "duplicate" },
      ];

  return [
    { id: "data", label: t("tableMenu.data"), icon: "table" },
    { id: "structure", label: t("tableMenu.structure"), icon: "list" },
    { id: "diagram", label: t("tableMenu.diagram"), icon: "diagram" },
    "separator",
    { id: "export", label: t("tableMenu.exportCsv"), icon: "download" },
    "separator",
    { id: "copy", label: t("tableMenu.copyName"), icon: "copy" },
    { id: "hide", label: t("tableMenu.hide"), icon: "eyeOff" },
    "separator",
    { id: "create", label: "SQL: Create", isMono: true },
    { id: "selectTop", label: "SQL: Select Top", isMono: true },
    ...schemaEntries,
    "separator",
    { id: "truncate", label: t("tableMenu.truncate"), icon: "trash", isDanger: true },
    { id: "drop", label: t("tableMenu.drop"), icon: "close", isDanger: true },
  ];
}
