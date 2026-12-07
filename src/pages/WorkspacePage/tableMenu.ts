import type { ContextMenuEntry } from "@/components/organisms/ContextMenu";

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

export const VIEW_MENU_ENTRIES: ContextMenuEntry[] = [
  { id: "data", label: "Ver dados", icon: "table" },
  { id: "structure", label: "Ver estrutura", icon: "list" },
  "separator",
  { id: "copy", label: "Copiar nome", icon: "copy" },
  { id: "hide", label: "Ocultar", icon: "eyeOff" },
  "separator",
  { id: "createView", label: "SQL: Create", isMono: true },
  { id: "selectTop", label: "SQL: Select Top", isMono: true },
];

export const TABLE_MENU_ENTRIES: ContextMenuEntry[] = [
  { id: "data", label: "Ver dados", icon: "table" },
  { id: "structure", label: "Ver estrutura", icon: "list" },
  { id: "diagram", label: "Ver diagrama ER", icon: "diagram" },
  "separator",
  { id: "export", label: "Exportar para CSV", icon: "download" },
  "separator",
  { id: "copy", label: "Copiar nome", icon: "copy" },
  { id: "hide", label: "Ocultar", icon: "eyeOff" },
  "separator",
  { id: "create", label: "SQL: Create", isMono: true },
  { id: "selectTop", label: "SQL: Select Top", isMono: true },
  "separator",
  { id: "rename", label: "Renomear", icon: "pencil" },
  { id: "duplicate", label: "Duplicar", icon: "duplicate" },
  "separator",
  { id: "truncate", label: "Truncar tabela", icon: "trash", isDanger: true },
  { id: "drop", label: "Excluir tabela (Drop)", icon: "close", isDanger: true },
];
