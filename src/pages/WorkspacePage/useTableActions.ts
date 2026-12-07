import { useState } from "react";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import * as queryService from "@/services/queryService";
import * as schemaService from "@/services/schemaService";
import { getErrorMessage } from "@/services/tauri";
import { useTabStore } from "@/stores/tabStore";
import { useNotifications } from "@/hooks/useNotifications";
import { useSqlContext } from "@/hooks/useSqlContext";
import { useTranslation } from "@/hooks/useTranslation";
import { downloadTextFile, toCsv } from "@/utils/export";
import {
  duplicateTableSql,
  formatSql,
  isCassandra,
  quoteIdentifier,
  viewDefinitionSql,
} from "@/utils/sql";
import type { TableMenuAction } from "./tableMenu";

const EXPORT_ROW_LIMIT = 100000;

export type PendingAction = {
  kind: "rename" | "truncate" | "drop";
  table: string;
};

export function useTableActions(
  sessionId: string,
  reloadTables: () => void,
  onHide: (table: string) => void,
) {
  const { openTable, openQuery, renameTable, removeTable } = useTabStore();
  const { schema, engine } = useSqlContext();
  const notifications = useNotifications();
  const { t } = useTranslation();
  const copyToClipboard = useCopyToClipboard();
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [isActing, setIsActing] = useState(false);

  function qualifiedName(table: string): string {
    return `${quoteIdentifier(schema, engine)}.${quoteIdentifier(table, engine)}`;
  }

  function runStatement(sql: string) {
    return queryService.executeQuery(sessionId, crypto.randomUUID(), sql);
  }

  async function exportTable(table: string) {
    const result = await schemaService.fetchTableRows(
      sessionId,
      schema,
      table,
      null,
      null,
      EXPORT_ROW_LIMIT,
      0,
    );
    downloadTextFile(`${table}.csv`, toCsv(result.columns, result.rows), "text/csv;charset=utf-8");
    notifications.success(
      t("tableActions.exported"),
      t("tableActions.exportedMessage", { count: result.rows.length, file: `${table}.csv` }),
    );
  }

  async function openViewDefinition(view: string) {
    if (isCassandra(engine)) {
      openQuery(await schemaService.getTableDdl(sessionId, schema, view));
      return;
    }

    const result = await runStatement(viewDefinitionSql(schema, view, engine));
    const definition = result.rows[0]?.[0];
    const hasDefinition = typeof definition === "string";

    if (!hasDefinition) {
      notifications.error(
        t("tableActions.definitionMissing"),
        t("tableActions.definitionMissingMessage", { name: view }),
      );
      return;
    }

    openQuery(formatSql(definition, engine));
  }

  async function duplicateTable(table: string) {
    const copyName = `${table}${t("tableActions.copySuffix")}`;
    for (const statement of duplicateTableSql(schema, table, copyName, engine)) {
      await runStatement(statement);
    }
    reloadTables();
    notifications.success(
      t("tableActions.duplicated"),
      t("tableActions.duplicatedMessage", { name: copyName }),
    );
  }

  async function handleMenuSelect(action: TableMenuAction, table: string) {
    try {
      switch (action) {
        case "data":
        case "structure":
          return openTable(table, action);
        case "diagram":
          return openTable(table, "diagram");
        case "export":
          return await exportTable(table);
        case "copy":
          return await copyToClipboard(table, t("tableActions.nameCopied"));
        case "hide":
          return onHide(table);
        case "create":
          return openQuery(await schemaService.getTableDdl(sessionId, schema, table));
        case "createView":
          return await openViewDefinition(table);
        case "selectTop":
          return openQuery(`SELECT *\nFROM ${qualifiedName(table)}\nLIMIT 100;`);
        case "duplicate":
          return await duplicateTable(table);
        case "rename":
        case "truncate":
        case "drop":
          return setPendingAction({ kind: action, table });
      }
    } catch (error) {
      notifications.error(t("tableActions.failed"), getErrorMessage(error));
    }
  }

  async function applyAction(action: PendingAction, newName: string) {
    const { kind, table } = action;

    if (kind === "rename") {
      await runStatement(
        `ALTER TABLE ${qualifiedName(table)} RENAME TO ${quoteIdentifier(newName, engine)}`,
      );
      renameTable(table, newName);
      notifications.success(
        t("tableActions.renamed"),
        t("tableActions.renamedMessage", { table, newName }),
      );
    } else if (kind === "truncate") {
      await runStatement(`TRUNCATE TABLE ${qualifiedName(table)}`);
      notifications.success(
        t("tableActions.truncated"),
        t("tableActions.truncatedMessage", { table }),
      );
    } else {
      await runStatement(`DROP TABLE ${qualifiedName(table)}`);
      removeTable(table);
      notifications.success(t("tableActions.dropped"), t("tableActions.droppedMessage", { table }));
    }
  }

  async function confirmAction(newName: string) {
    if (!pendingAction) return;

    const trimmedName = newName.trim();
    const isRenameWithoutChange =
      pendingAction.kind === "rename" &&
      (trimmedName === "" || trimmedName === pendingAction.table);

    if (isRenameWithoutChange) {
      setPendingAction(null);
      return;
    }

    setIsActing(true);

    try {
      await applyAction(pendingAction, trimmedName);
      setPendingAction(null);
      reloadTables();
    } catch (error) {
      notifications.error(t("tableActions.failed"), getErrorMessage(error));
    } finally {
      setIsActing(false);
    }
  }

  return {
    pendingAction,
    isActing,
    handleMenuSelect,
    confirmAction,
    cancelAction: () => setPendingAction(null),
  };
}
