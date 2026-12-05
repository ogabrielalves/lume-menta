export type TableView = "data" | "structure" | "diagram";

export type TableTab = {
  id: string;
  kind: "table";
  table: string;
  view: TableView;
};

export type QueryTab = {
  id: string;
  kind: "query";
  title: string;
  initialSql: string;
};

export type WorkspaceTab = TableTab | QueryTab;
