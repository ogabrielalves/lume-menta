import { useState } from "react";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import * as queryService from "@/services/queryService";
import * as schemaService from "@/services/schemaService";
import { getErrorMessage } from "@/services/tauri";
import { useTabStore } from "@/stores/tabStore";
import { useNotifications } from "@/hooks/useNotifications";
import { DEFAULT_SCHEMA } from "@/utils/constants";
import { downloadTextFile, toCsv } from "@/utils/export";
import { quoteIdentifier } from "@/utils/sql";
import type { TableMenuAction } from "./tableMenu";

const EXPORT_ROW_LIMIT = 100000;

export type PendingAction = {
  kind: "rename" | "truncate" | "drop";
  table: string;
};

function qualifiedName(table: string): string {
  return `${quoteIdentifier(DEFAULT_SCHEMA)}.${quoteIdentifier(table)}`;
}

export function useTableActions(
  sessionId: string,
  reloadTables: () => void,
  onHide: (table: string) => void,
) {
  const { openTable, openQuery, renameTable, removeTable } = useTabStore();
  const notifications = useNotifications();
  const copyToClipboard = useCopyToClipboard();
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [isActing, setIsActing] = useState(false);

  function runStatement(sql: string) {
    return queryService.executeQuery(sessionId, crypto.randomUUID(), sql);
  }

  async function exportTable(table: string) {
    const result = await schemaService.fetchTableRows(
      sessionId,
      DEFAULT_SCHEMA,
      table,
      null,
      null,
      EXPORT_ROW_LIMIT,
      0,
    );
    downloadTextFile(`${table}.csv`, toCsv(result.columns, result.rows), "text/csv;charset=utf-8");
    notifications.success("Exportado", `${result.rows.length} linhas salvas em ${table}.csv.`);
  }

  async function duplicateTable(table: string) {
    const copyName = `${table}_copia`;
    await runStatement(`CREATE TABLE ${qualifiedName(copyName)} AS TABLE ${qualifiedName(table)}`);
    reloadTables();
    notifications.success("Tabela duplicada", `Criada ${copyName}.`);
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
          return await copyToClipboard(table, "Nome copiado.");
        case "hide":
          return onHide(table);
        case "create":
          return openQuery(await schemaService.getTableDdl(sessionId, DEFAULT_SCHEMA, table));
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
      notifications.error("Ação não concluída", getErrorMessage(error));
    }
  }

  async function applyAction(action: PendingAction, newName: string) {
    const { kind, table } = action;

    if (kind === "rename") {
      await runStatement(
        `ALTER TABLE ${qualifiedName(table)} RENAME TO ${quoteIdentifier(newName)}`,
      );
      renameTable(table, newName);
      notifications.success("Tabela renomeada", `${table} agora é ${newName}.`);
    } else if (kind === "truncate") {
      await runStatement(`TRUNCATE TABLE ${qualifiedName(table)}`);
      notifications.success("Tabela esvaziada", `Todas as linhas de ${table} foram apagadas.`);
    } else {
      await runStatement(`DROP TABLE ${qualifiedName(table)}`);
      removeTable(table);
      notifications.success("Tabela excluída", `${table} foi removida.`);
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
      notifications.error("Ação não concluída", getErrorMessage(error));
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
