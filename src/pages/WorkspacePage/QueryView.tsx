import { useState } from "react";
import type { TableSelection } from "@/utils/selection";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { EmptyState } from "@/components/atoms/EmptyState";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { Spinner } from "@/components/atoms/Spinner";
import { SegmentedControl } from "@/components/molecules/SegmentedControl";
import { DataTable } from "@/components/organisms/DataTable";
import { JsonViewer } from "@/components/organisms/JsonViewer";
import { SqlEditor } from "@/components/organisms/SqlEditor";
import { SplitPaneLayout } from "@/components/templates/SplitPaneLayout";
import { Icon } from "@/components/particles/Icon";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useQueryRunner } from "@/hooks/useQueryRunner";
import { useNotifications } from "@/hooks/useNotifications";
import { downloadTextFile, rowToObject, toCsv, toJson } from "@/utils/export";

type QueryViewProps = {
  sessionId: string;
  connectionLabel: string;
  initialSql: string;
};

const COMMIT_OPTIONS = [
  { value: "auto", label: "Auto commit" },
  { value: "manual", label: "Manual", isDisabled: true, hint: "Em breve" },
];

export function QueryView({ sessionId, connectionLabel, initialSql }: QueryViewProps) {
  const { result, error, isRunning, run, cancel } = useQueryRunner(sessionId, connectionLabel);
  const notifications = useNotifications();
  const copyToClipboard = useCopyToClipboard();
  const [sql, setSql] = useState(initialSql);
  const [selectedSql, setSelectedSql] = useState("");
  const [selection, setSelection] = useState<TableSelection | null>(null);
  const [isJsonOpen, setIsJsonOpen] = useState(true);

  const sqlToRun = selectedSql.trim() ? selectedSql : sql;
  const hasSql = sqlToRun.trim().length > 0;
  const canRun = hasSql && !isRunning;
  const hasColumns = result !== null && result.columns.length > 0;
  const hasRows = result !== null && result.rows.length > 0;
  const shouldShowJson = isJsonOpen && hasColumns;
  const selectedRowIndex = selection ? Math.min(selection.anchor.row, selection.focus.row) : 0;
  const selectedRow = result?.rows[selectedRowIndex];

  function handleRun() {
    if (!canRun) return;

    setSelection(null);
    void run(sqlToRun);
  }

  function handleCopyJson() {
    if (!result || !selectedRow) return;

    const json = JSON.stringify(rowToObject(result.columns, selectedRow), null, 2);
    void copyToClipboard(json, "JSON copiado.");
  }

  function handleExport(format: "csv" | "json") {
    if (!result) return;

    if (format === "csv") {
      downloadTextFile(
        "consulta.csv",
        toCsv(result.columns, result.rows),
        "text/csv;charset=utf-8",
      );
    } else {
      downloadTextFile("consulta.json", toJson(result.columns, result.rows), "application/json");
    }

    notifications.success("Exportado", `Resultado salvo em consulta.${format}.`);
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
    if (!result) return <EmptyState message="Execute uma consulta para ver os dados aqui." />;
    if (!hasColumns) {
      const noun = result.affectedRows === 1 ? "linha afetada" : "linhas afetadas";
      return (
        <p className="p-6 text-fg-soft">
          Comando executado com sucesso. {result.affectedRows} {noun}.
        </p>
      );
    }
    if (!hasRows) return <EmptyState message="A consulta não retornou linhas." />;

    return (
      <DataTable
        columns={result.columns}
        rows={result.rows}
        selection={selection}
        onSelectionChange={setSelection}
      />
    );
  }

  const jsonPanel =
    shouldShowJson && result ? (
      <JsonViewer
        rowLabel={selectedRow ? `Linha ${selectedRowIndex + 1}` : null}
        data={selectedRow ? rowToObject(result.columns, selectedRow) : null}
        onCopy={handleCopyJson}
        onClose={() => setIsJsonOpen(false)}
      />
    ) : null;

  return (
    <SplitPaneLayout panel={jsonPanel}>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-line bg-panel px-5 py-3">
        {isRunning ? (
          <Button variant="danger" onClick={() => void cancel()}>
            <Icon name="close" />
            Cancelar
          </Button>
        ) : (
          <Button variant="primary" disabled={!canRun} onClick={handleRun}>
            <Icon name="play" />
            Executar
            <span className="rounded-sm bg-code-key px-1.5 py-0.5 font-mono text-3xs font-medium">
              Ctrl ↵
            </span>
          </Button>
        )}
        <SegmentedControl
          label="Modo de commit"
          options={COMMIT_OPTIONS}
          value="auto"
          onChange={() => undefined}
        />
        <span className="flex-1" />
        <span className="text-xs text-dim">Selecione um trecho para executar só ele</span>
      </div>

      <SqlEditor
        value={sql}
        onChange={setSql}
        onRun={handleRun}
        onSelectionChange={setSelectedSql}
      />

      <div className="flex flex-wrap items-center gap-3 border-y border-line bg-panel px-5 py-2.5">
        <h2 className="border-b-2 border-accent-strong py-1.5 text-[13px] font-semibold">
          Resultados
        </h2>
        {hasColumns && result && (
          <Badge size="md">
            {result.rows.length} {result.rows.length === 1 ? "linha" : "linhas"}
          </Badge>
        )}
        {result && (
          <span className="font-mono text-xs text-dim">
            {result.affectedRows} afetadas · {result.elapsedMs} ms
            {result.hasMore ? " · mostrando as primeiras linhas; refine com LIMIT" : ""}
          </span>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden bg-app">{renderResult()}</div>

      <footer className="flex shrink-0 flex-wrap items-center gap-2.5 border-t border-line bg-panel px-5 py-2.5">
        <span className="flex-1" />
        <Button
          isActive={isJsonOpen}
          aria-pressed={isJsonOpen}
          onClick={() => setIsJsonOpen(!isJsonOpen)}
        >
          <Icon name="braces" />
          Ver em JSON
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
    </SplitPaneLayout>
  );
}
