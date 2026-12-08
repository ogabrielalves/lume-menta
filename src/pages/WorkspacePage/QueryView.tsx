import { buildColumnNameEntries } from "./columnMenu";
import { buildTableCompletions } from "@/utils/autocomplete";
import { useState } from "react";
import type { TableSelection } from "@/utils/selection";
import { isCassandra } from "@/utils/sql";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { EmptyState } from "@/components/atoms/EmptyState";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { Spinner } from "@/components/atoms/Spinner";
import { SegmentedControl } from "@/components/molecules/SegmentedControl";
import { ContextMenu } from "@/components/organisms/ContextMenu";
import type { ContextMenuEntry } from "@/components/organisms/ContextMenu";
import { DataTable } from "@/components/organisms/DataTable";
import { JsonViewer } from "@/components/organisms/JsonViewer";
import { SqlEditor } from "@/components/organisms/SqlEditor";
import { SplitPaneLayout } from "@/components/templates/SplitPaneLayout";
import { Icon } from "@/components/particles/Icon";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useSqlContext } from "@/hooks/useSqlContext";
import { useTranslation } from "@/hooks/useTranslation";
import type { Translate } from "@/utils/translate";
import { useQueryRunner } from "@/hooks/useQueryRunner";
import { useNotifications } from "@/hooks/useNotifications";
import {
  downloadTextFile,
  toCsv,
  toInsertSql,
  toJson,
  toJsonData,
  toMarkdown,
  toPlainText,
} from "@/utils/export";
import {
  describeSelectedRows,
  describeSelection,
  getSelectionBounds,
  sliceSelection,
} from "@/utils/selection";

type QueryViewProps = {
  sessionId: string;
  connectionLabel: string;
  initialSql: string;
  tableNames: string[];
  onSqlChange: (sql: string) => void;
  onSave: () => void;
};

const RESULT_TABLE_NAME = "tabela";

function buildMenuEntries(t: Translate, columnEntries: ContextMenuEntry[]): ContextMenuEntry[] {
  return [
    ...columnEntries,
    { id: "copyJson", label: t("copyAs.json"), icon: "json" },
    { id: "copyMarkdown", label: t("copyAs.markdown"), icon: "list" },
    { id: "copySql", label: t("copyAs.sql"), icon: "code" },
    { id: "copyText", label: t("copyAs.text"), icon: "copy" },
  ];
}

function buildCommitOptions(t: Translate) {
  return [
    { value: "auto", label: "Auto commit" },
    { value: "manual", label: "Manual", isDisabled: true, hint: t("engineType.comingSoon") },
  ];
}

export function QueryView({
  sessionId,
  connectionLabel,
  initialSql,
  tableNames,
  onSqlChange,
  onSave,
}: QueryViewProps) {
  const { result, error, isRunning, run, cancel } = useQueryRunner(sessionId, connectionLabel);
  const notifications = useNotifications();
  const { t } = useTranslation();
  const { engine } = useSqlContext();
  const copyToClipboard = useCopyToClipboard();
  const [sql, setSql] = useState(initialSql);
  const [selectedSql, setSelectedSql] = useState("");
  const [selection, setSelection] = useState<TableSelection | null>(null);
  const [isJsonOpen, setIsJsonOpen] = useState(false);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  const sqlToRun = selectedSql.trim() ? selectedSql : sql;
  const hasSql = sqlToRun.trim().length > 0;
  const canRun = hasSql && !isRunning;
  const hasColumns = result !== null && result.columns.length > 0;
  const hasRows = result !== null && result.rows.length > 0;
  const shouldShowJson = isJsonOpen && hasColumns;

  const bounds =
    selection && result && hasRows
      ? getSelectionBounds(selection, result.rows.length, result.columns.length)
      : null;
  const selectionLabel = bounds ? describeSelection(selection?.mode ?? "rows", bounds, t) : "";
  const firstRowBounds =
    result && hasRows
      ? { rowStart: 0, rowEnd: 0, columnStart: 0, columnEnd: result.columns.length - 1 }
      : null;
  const jsonBounds = bounds ?? firstRowBounds;
  const jsonSlice =
    result && jsonBounds ? sliceSelection(result.columns, result.rows, jsonBounds) : null;
  const jsonData = jsonSlice ? toJsonData(jsonSlice.columns, jsonSlice.rows) : null;
  const isSingleSelection = selectionLabel.startsWith("1 ");
  const menuTitle = isSingleSelection
    ? t("selection.selectedOne", { label: selectionLabel })
    : t("selection.selectedOther", { label: selectionLabel });

  const isColumnSelection = selection?.mode === "columns";
  const selectedColumnNames =
    result && bounds
      ? result.columns.slice(bounds.columnStart, bounds.columnEnd + 1).map((column) => column.name)
      : [];
  const columnEntries = isColumnSelection ? buildColumnNameEntries(selectedColumnNames, t) : [];

  const hasAffectedCount = !isCassandra(engine);

  function handleMenuSelect(id: string) {
    setMenu(null);

    if (!result || !bounds) return;

    const slice = sliceSelection(result.columns, result.rows, bounds);

    if (id === "copyColumnNames") {
      void copyToClipboard(selectedColumnNames.join(", "), t("columnNames.copied"));
    }

    if (id === "copyJson") {
      void copyToClipboard(
        toJson(slice.columns, slice.rows),
        t("copyAs.jsonDone", { label: selectionLabel }),
      );
    }

    if (id === "copyMarkdown") {
      void copyToClipboard(
        toMarkdown(slice.columns, slice.rows),
        t("copyAs.markdownDone", { label: selectionLabel }),
      );
    }

    if (id === "copySql") {
      void copyToClipboard(
        toInsertSql(RESULT_TABLE_NAME, slice.columns, slice.rows, engine),
        t("copyAs.sqlDone", { label: selectionLabel }),
      );
    }

    if (id === "copyText") {
      void copyToClipboard(
        toPlainText(slice.rows),
        t("copyAs.textDone", { label: selectionLabel }),
      );
    }
  }

  function handleSqlChange(next: string) {
    setSql(next);
    onSqlChange(next);
  }

  function handleRun() {
    if (!canRun) return;

    setSelection(null);
    void run(sqlToRun);
  }

  function handleCopyValues() {
    if (!result || !bounds) return;

    const slice = sliceSelection(result.columns, result.rows, bounds);
    const isSingleValue = slice.rows.length === 1 && slice.columns.length === 1;

    void copyToClipboard(
      toPlainText(slice.rows),
      t(isSingleValue ? "values.copiedOne" : "values.copiedOther"),
    );
  }

  function handleCopyJson() {
    if (!jsonData) return;

    void copyToClipboard(JSON.stringify(jsonData, null, 2), t("copyAs.jsonCopied"));
  }

  function handleExport(format: "csv" | "json") {
    if (!result) return;

    const exportName = t("query.exportName");

    if (format === "csv") {
      downloadTextFile(
        `${exportName}.csv`,
        toCsv(result.columns, result.rows),
        "text/csv;charset=utf-8",
      );
    } else {
      downloadTextFile(
        `${exportName}.json`,
        toJson(result.columns, result.rows),
        "application/json",
      );
    }

    notifications.success(
      t("tableActions.exported"),
      t("query.exportedMessage", { file: `${exportName}.${format}` }),
    );
  }

  function renderResult() {
    if (isRunning)
      return (
        <div className="p-6">
          <Spinner />
        </div>
      );
    if (error)
      return (
        <div className="p-4">
          <ErrorMessage message={error} />
        </div>
      );
    if (!result) return <EmptyState message={t("query.emptyResult")} />;
    if (!hasColumns) {
      if (!hasAffectedCount) {
        return <p className="p-6 text-fg-soft">{t("query.commandDone")}</p>;
      }

      const isSingleAffected = result.affectedRows === 1;
      const affected = isSingleAffected
        ? t("query.affectedOne", { count: result.affectedRows })
        : t("query.affectedOther", { count: result.affectedRows });
      return <p className="p-6 text-fg-soft">{t("query.commandSucceeded", { affected })}</p>;
    }
    if (!hasRows) return <EmptyState message={t("query.noRows")} />;

    return (
      <DataTable
        columns={result.columns}
        rows={result.rows}
        selection={selection}
        onSelectionChange={setSelection}
        onOpenMenu={(x, y) => setMenu({ x, y })}
        onCopy={handleCopyValues}
      />
    );
  }

  const jsonPanel =
    shouldShowJson && result ? (
      <JsonViewer
        rowLabel={jsonBounds ? describeSelectedRows(jsonBounds, t) : null}
        data={jsonData}
        onCopy={handleCopyJson}
        onClose={() => setIsJsonOpen(false)}
      />
    ) : null;

  return (
    <SplitPaneLayout panel={jsonPanel}>
      <div className="flex flex-wrap items-center gap-3.5 px-6 py-4">
        {isRunning ? (
          <Button variant="danger" onClick={() => void cancel()}>
            <Icon name="close" />
            {t("common.cancel")}
          </Button>
        ) : (
          <Button variant="primary" disabled={!canRun} onClick={handleRun}>
            <Icon name="play" />
            {t("query.run")}
            <span className="rounded-[5px] bg-code-key px-1.5 py-0.5 font-mono text-2xs font-medium">
              Ctrl ↵
            </span>
          </Button>
        )}
        <SegmentedControl
          label={t("query.commitMode")}
          options={buildCommitOptions(t)}
          value="auto"
          onChange={() => undefined}
        />
        <span className="flex-1" />
        <span className="text-[12.5px] text-dim">{t("query.selectionHint")}</span>
      </div>

      <div className="mx-6 flex max-h-[45%] min-h-52 shrink-0 flex-col">
        <SqlEditor
          value={sql}
          completions={buildTableCompletions(tableNames, engine)}
          onChange={handleSqlChange}
          onRun={handleRun}
          onSave={onSave}
          onSelectionChange={setSelectedSql}
        />
      </div>

      <section className="mx-6 mt-4 mb-6 flex min-h-0 flex-1 flex-col rounded-2xl border border-line-strong bg-editor">
        <div className="flex h-[46px] shrink-0 items-center gap-3 border-b border-line px-2">
          <h2 className="flex items-center self-stretch border-b-2 border-accent-strong px-3.5 text-[13px] font-semibold">
            {t("query.results")}
          </h2>
          {hasColumns && result && (
            <Badge size="md">
              {describeSelection(
                "rows",
                { rowStart: 0, rowEnd: result.rows.length - 1, columnStart: 0, columnEnd: 0 },
                t,
              )}
            </Badge>
          )}
          {result && (
            <span className="font-mono text-xs text-dim">
              {hasAffectedCount && `${t("query.affectedShort", { count: result.affectedRows })} · `}
              {result.elapsedMs} ms
              {result.hasMore ? ` · ${t("query.hasMore")}` : ""}
            </span>
          )}
        </div>

        <div className="min-h-0 flex-1 overflow-hidden">{renderResult()}</div>

        <footer className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-line px-4 py-2.5">
          <span className="flex-1" />
          <Button
            isActive={isJsonOpen}
            aria-pressed={isJsonOpen}
            onClick={() => setIsJsonOpen(!isJsonOpen)}
          >
            <Icon name="braces" />
            {t("query.viewJson")}
          </Button>
          <Button disabled={!hasColumns} onClick={() => handleExport("csv")}>
            <Icon name="download" />
            CSV
          </Button>
          <Button disabled={!hasColumns} onClick={() => handleExport("json")}>
            <Icon name="download" />
            JSON
          </Button>
        </footer>
      </section>
      {menu && (
        <ContextMenu
          title={menuTitle}
          x={menu.x}
          y={menu.y}
          entries={buildMenuEntries(t, columnEntries)}
          onSelect={handleMenuSelect}
          onClose={() => setMenu(null)}
        />
      )}
    </SplitPaneLayout>
  );
}
