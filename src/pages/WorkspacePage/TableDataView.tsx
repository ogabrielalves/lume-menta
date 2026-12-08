import { buildColumnNameEntries } from "./columnMenu";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/atoms/Button";
import { EmptyState } from "@/components/atoms/EmptyState";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { ContextMenu } from "@/components/organisms/ContextMenu";
import type { ContextMenuEntry } from "@/components/organisms/ContextMenu";
import { DataTable } from "@/components/organisms/DataTable";
import type { ForeignKeyTarget } from "@/components/organisms/DataTable";
import { Modal } from "@/components/organisms/Modal";
import { JsonViewer } from "@/components/organisms/JsonViewer";
import { Pagination } from "@/components/molecules/Pagination";
import { PendingChangesBar } from "@/components/organisms/PendingChangesBar";
import { SplitPaneLayout } from "@/components/templates/SplitPaneLayout";
import { Icon } from "@/components/particles/Icon";
import { useAsyncData } from "@/hooks/useAsyncData";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import { useTableRows } from "@/hooks/useTableRows";
import { useActivityRecorder } from "@/hooks/useActivityRecorder";
import { useNotifications } from "@/hooks/useNotifications";
import { useTranslation } from "@/hooks/useTranslation";
import * as schemaService from "@/services/schemaService";
import { getErrorMessage } from "@/services/tauri";
import { useTabStore } from "@/stores/tabStore";
import type { FilterOperator } from "@/types/generated/FilterOperator";
import type { TableFilter } from "@/types/generated/TableFilter";
import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { PAGE_SIZE } from "@/utils/constants";
import { useSqlContext } from "@/hooks/useSqlContext";
import { toInsertSql, toJson, toJsonData, toMarkdown, toPlainText } from "@/utils/export";
import {
  describeSelectedRows,
  describeSelection,
  getSelectionBounds,
  sliceSelection,
} from "@/utils/selection";
import type { TableSelection } from "@/utils/selection";
import {
  buildChangeSql,
  buildInsertSql,
  cellToEditableText,
  cloneRowEdits,
  editKey,
  removeRowEdits,
  toRowChanges,
  toRowInserts,
  toRowKeys,
  toPasteCells,
} from "@/utils/tableChanges";
import { isCassandra } from "@/utils/sql";
import type { PendingEdits, PendingValue } from "@/utils/tableChanges";

type RowMenuState = { x: number; y: number };
type CellTarget = { rowIndex: number; columnName: string };

type TableDataViewProps = {
  sessionId: string;
  table: string;
};

const OPERATORS: { value: FilterOperator; label: string }[] = [
  { value: "equals", label: "equals" },
  { value: "notEquals", label: "does not equal" },
  { value: "like", label: "like" },
  { value: "notLike", label: "not like" },
  { value: "ilike", label: "ilike" },
  { value: "notIlike", label: "not ilike" },
  { value: "lessThan", label: "less than" },
  { value: "lessThanOrEqual", label: "less than or equal" },
  { value: "greaterThan", label: "greater than" },
  { value: "greaterThanOrEqual", label: "greater than or equal" },
  { value: "in", label: "in" },
  { value: "notIn", label: "not in" },
  { value: "isNull", label: "is null" },
  { value: "isNotNull", label: "is not null" },
];

const CASSANDRA_OPERATORS: FilterOperator[] = [
  "equals",
  "like",
  "lessThan",
  "lessThanOrEqual",
  "greaterThan",
  "greaterThanOrEqual",
  "in",
];
const OPERATORS_WITHOUT_VALUE: FilterOperator[] = ["isNull", "isNotNull"];
const LIST_OPERATORS: FilterOperator[] = ["in", "notIn"];
const FIRST_ROW_SELECTION: TableSelection = {
  mode: "rows",
  anchor: { row: 0, column: 0 },
  focus: { row: 0, column: 0 },
};

export function TableDataView({ sessionId, table }: TableDataViewProps) {
  const { schema, engine } = useSqlContext();
  const {
    columns,
    rows,
    page,
    hasMore,
    isLoading,
    error,
    loadedAt,
    sort,
    toggleSort,
    applyFilter,
    reload,
    goToPage,
    goToLastPage,
    totalRows,
  } = useTableRows(sessionId, table);
  const notifications = useNotifications();
  const { t, locale } = useTranslation();
  const recordActivity = useActivityRecorder();
  const copyToClipboard = useCopyToClipboard();
  const [column, setColumn] = useState("");
  const [operator, setOperator] = useState<FilterOperator>("equals");
  const [value, setValue] = useState("");
  const [selection, setSelection] = useState<TableSelection | null>(FIRST_ROW_SELECTION);
  const [menu, setMenu] = useState<RowMenuState | null>(null);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isJsonOpen, setIsJsonOpen] = useState(false);
  const [edits, setEdits] = useState<PendingEdits>(new Map());
  const [newRowCount, setNewRowCount] = useState(0);
  const [isSqlOpen, setIsSqlOpen] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const setTableDirty = useTabStore((state) => state.setTableDirty);
  const openTableWithFilter = useTabStore((state) => state.openTableWithFilter);
  const pendingTableFilter = useTabStore((state) => state.pendingTableFilter);
  const clearPendingTableFilter = useTabStore((state) => state.clearPendingTableFilter);
  const loadStructure = useCallback(
    () => schemaService.describeTable(sessionId, schema, table),
    [sessionId, schema, table],
  );
  const { data: structure } = useAsyncData(loadStructure);

  const foreignKeys = useMemo(() => {
    const map = new Map<string, ForeignKeyTarget>();

    structure?.relations.forEach((relation) => {
      const isOutgoing = relation.fromTable === table;

      if (isOutgoing) {
        map.set(relation.fromColumn, { table: relation.toTable, column: relation.toColumn });
      }
    });

    return map;
  }, [structure, table]);

  const primaryColumns = useMemo(
    () => structure?.columns.filter((item) => item.isPrimary).map((item) => item.name) ?? [],
    [structure],
  );
  const canEdit = primaryColumns.length > 0;
  const editableColumns = useMemo(
    () =>
      new Set(
        canEdit
          ? columns.map((item) => item.name).filter((name) => !primaryColumns.includes(name))
          : [],
      ),
    [canEdit, columns, primaryColumns],
  );
  const nullableColumns = useMemo(
    () =>
      new Set(structure?.columns.filter((item) => item.isNullable).map((item) => item.name) ?? []),
    [structure],
  );
  const displayRows = useMemo(
    () => [
      ...rows,
      ...Array.from({ length: newRowCount }, () => columns.map((): JsonValue => null)),
    ],
    [rows, columns, newRowCount],
  );
  const hasChanges = edits.size > 0 || newRowCount > 0;
  const changes = useMemo(
    () => toRowChanges(edits, rows, columns, primaryColumns),
    [edits, rows, columns, primaryColumns],
  );
  const inserts = useMemo(
    () => toRowInserts(edits, rows.length, newRowCount, columns),
    [edits, rows.length, newRowCount, columns],
  );
  const pendingCount = changes.length + inserts.length;
  const sqlLines = useMemo(
    () => [
      ...buildChangeSql(table, changes, engine, columns),
      ...buildInsertSql(table, inserts, engine, columns),
    ],
    [table, changes, inserts, engine, columns],
  );
  const canSort = !isCassandra(engine);
  const operators = isCassandra(engine)
    ? OPERATORS.filter((item) => CASSANDRA_OPERATORS.includes(item.value))
    : OPERATORS;
  const isReadOnlyTable = structure !== null && !canEdit;
  const editHint = isReadOnlyTable ? t("tableData.readOnlyHint") : t("tableData.editHint");

  useEffect(() => {
    setTableDirty(table, hasChanges);

    return () => setTableDirty(table, false);
  }, [table, hasChanges, setTableDirty]);

  useEffect(() => {
    const isForThisTable = pendingTableFilter?.table === table;
    const nextFilter = isForThisTable ? pendingTableFilter.filter : null;

    if (nextFilter === null) return;

    setColumn(nextFilter.column);
    setOperator(nextFilter.operator);
    setValue(nextFilter.value);
    setSelection(FIRST_ROW_SELECTION);
    applyFilter(nextFilter);
    clearPendingTableFilter();
  }, [pendingTableFilter, table, applyFilter, clearPendingTableFilter]);

  const selectedColumn = columns.some((item) => item.name === column) ? column : columns[0]?.name;
  const bounds =
    selection && displayRows.length > 0
      ? getSelectionBounds(selection, displayRows.length, columns.length)
      : null;
  const selectionMode = selection?.mode ?? "rows";
  const selectedRowIndex = bounds?.rowStart ?? 0;
  const jsonSlice = bounds ? sliceSelection(columns, displayRows, bounds) : null;
  const jsonData = jsonSlice ? toJsonData(jsonSlice.columns, jsonSlice.rows) : null;
  const selectedRowCount = bounds ? bounds.rowEnd - bounds.rowStart + 1 : 0;
  const selectionLabel = bounds ? describeSelection(selectionMode, bounds, t) : "";
  const selectedRowIndexes = Array.from(
    { length: selectedRowCount },
    (_, offset) => selectedRowIndex + offset,
  );
  const isRowBasedSelection = selectionMode !== "columns";
  const isOnlyNewRowsSelected = selectedRowIndex >= rows.length;
  const hasNewRowSelected = selectedRowIndexes.some((index) => index >= rows.length);
  const isMixedSelection = hasNewRowSelected && !isOnlyNewRowsSelected;
  const canChangeRows = canEdit && isRowBasedSelection && bounds !== null;
  const canDeleteSelection = canChangeRows && !isMixedSelection;
  const nullTargets = bounds ? findNullTargets() : [];
  const canSetNull = canEdit && nullTargets.length > 0;
  const isSingleRowSelected = selectedRowCount === 1;
  const deleteLabel = isSingleRowSelected
    ? t("tableData.deleteOne")
    : t("tableData.deleteOther", { count: selectedRowCount });
  const cloneLabel = isSingleRowSelected
    ? t("tableData.cloneOne")
    : t("tableData.cloneOther", { count: selectedRowCount });
  const copyEntries: ContextMenuEntry[] = [
    { id: "copyJson", label: t("copyAs.json"), icon: "json" },
    { id: "copyMarkdown", label: t("copyAs.markdown"), icon: "list" },
    { id: "copySql", label: t("copyAs.sql"), icon: "code" },
    { id: "copyText", label: t("copyAs.text"), icon: "copy" },
  ];
  const nullEntries: ContextMenuEntry[] = canSetNull
    ? ["separator", { id: "setNull", label: t("tableData.setNull"), icon: "minus" }]
    : [];
  const rowEntries: ContextMenuEntry[] = canEdit
    ? [
        "separator",
        { id: "addRow", label: t("tableData.addRow"), icon: "plus" },
        ...(canChangeRows
          ? [{ id: "cloneRow", label: cloneLabel, icon: "duplicate" as const }]
          : []),
        ...(canDeleteSelection
          ? [{ id: "delete", label: deleteLabel, icon: "trash" as const, isDanger: true }]
          : []),
      ]
    : [];
  const isColumnSelection = selection?.mode === "columns";
  const selectedColumnNames = bounds
    ? columns.slice(bounds.columnStart, bounds.columnEnd + 1).map((column) => column.name)
    : [];
  const columnEntries = isColumnSelection ? buildColumnNameEntries(selectedColumnNames, t) : [];
  const menuEntries: ContextMenuEntry[] = [
    ...columnEntries,
    ...copyEntries,
    ...nullEntries,
    ...rowEntries,
  ];
  const isSingleSelection = selectionLabel.startsWith("1 ");
  const menuTitle = isSingleSelection
    ? t("selection.selectedOne", { label: selectionLabel })
    : t("selection.selectedOther", { label: selectionLabel });
  const isNullOperator = OPERATORS_WITHOUT_VALUE.includes(operator);
  const isListOperator = LIST_OPERATORS.includes(operator);
  const hasFilterValue = value.trim().length > 0;
  const shouldApplyFilter = isNullOperator || hasFilterValue;
  const hasNoRows = displayRows.length === 0;
  const isFirstLoad = isLoading && hasNoRows;
  const totalPages = totalRows === null ? undefined : Math.max(1, Math.ceil(totalRows / PAGE_SIZE));
  const hasNextPage = totalPages === undefined ? hasMore : page + 1 < totalPages;
  const hasPreviousPage = page > 0;
  const firstRowNumber = page * PAGE_SIZE + 1;
  const lastRowNumber = page * PAGE_SIZE + rows.length;
  const statusLabel = isLoading
    ? t("tableData.refreshing")
    : t("tableData.updatedAt", { time: new Date(loadedAt).toLocaleTimeString(locale) });

  function warnAboutPendingChanges() {
    notifications.warning(t("tableData.pendingTitle"), t("tableData.pendingMessage"));
  }

  function handleOpenForeignKey(target: ForeignKeyTarget, value: JsonValue) {
    const filter: TableFilter = {
      column: target.column,
      operator: "equals",
      value: cellToEditableText(value),
    };

    openTableWithFilter(target.table, filter);
  }

  function findNullTargets(): CellTarget[] {
    if (!bounds) return [];

    return selectedRowIndexes.flatMap((rowIndex) => {
      const isNewRow = rowIndex >= rows.length;

      return columns
        .slice(bounds.columnStart, bounds.columnEnd + 1)
        .filter((item) => nullableColumns.has(item.name))
        .filter((item) => isNewRow || editableColumns.has(item.name))
        .map((item) => ({ rowIndex, columnName: item.name }));
    });
  }

  function setPendingValue(
    next: Map<string, PendingValue>,
    rowIndex: number,
    columnName: string,
    newValue: PendingValue,
  ) {
    const columnIndex = columns.findIndex((item) => item.name === columnName);
    const isNewRow = rowIndex >= rows.length;
    const original = isNewRow ? undefined : rows[rowIndex]?.[columnIndex];
    const originalValue = original === null ? null : cellToEditableText(original);
    const isUnchanged = isNewRow ? newValue === "" : newValue === originalValue;
    const key = editKey(rowIndex, columnName);

    if (isUnchanged) {
      next.delete(key);
      return;
    }

    next.set(key, newValue);
  }

  function handleEditCell(rowIndex: number, columnName: string, newValue: string) {
    const next = new Map(edits);
    setPendingValue(next, rowIndex, columnName, newValue);
    setEdits(next);
  }

  function handleSetNull() {
    const next = new Map(edits);

    nullTargets.forEach((target) => {
      setPendingValue(next, target.rowIndex, target.columnName, null);
    });

    setEdits(next);
  }

  function handlePasteValues(text: string) {
    const hasText = text.length > 0;

    if (!bounds || !hasText) return;

    const next = new Map(edits);
    const targets = toPasteCells(text, bounds, displayRows.length, columns.length).filter(
      (cell) => cell.rowIndex >= rows.length || editableColumns.has(columns[cell.columnIndex].name),
    );
    const hasNoTargets = targets.length === 0;

    if (hasNoTargets) {
      notifications.warning(t("values.pasteFailed"), t("values.notEditable"));
      return;
    }

    targets.forEach((cell) => {
      const columnName = columns[cell.columnIndex].name;
      const shouldBeNull = cell.value === "" && nullableColumns.has(columnName);

      setPendingValue(next, cell.rowIndex, columnName, shouldBeNull ? null : cell.value);
    });
    setEdits(next);
  }

  function selectRow(rowIndex: number) {
    setSelection({
      mode: "rows",
      anchor: { row: rowIndex, column: 0 },
      focus: { row: rowIndex, column: 0 },
    });
  }

  function handleAddRow() {
    const newRowIndex = displayRows.length;

    setNewRowCount(newRowCount + 1);
    selectRow(newRowIndex);
  }

  function handleCloneRows() {
    const firstCloneIndex = displayRows.length;
    const next = selectedRowIndexes.reduce<Map<string, PendingValue>>(
      (current, rowIndex, offset) => {
        const sourceRow = columns.map((item, columnIndex) => {
          const key = editKey(rowIndex, item.name);
          const hasPending = current.has(key);

          return hasPending ? (current.get(key) ?? null) : displayRows[rowIndex][columnIndex];
        });

        return cloneRowEdits(current, sourceRow, columns, firstCloneIndex + offset, primaryColumns);
      },
      new Map(edits),
    );

    setEdits(next);
    setNewRowCount(newRowCount + selectedRowCount);
    selectRow(firstCloneIndex + selectedRowCount - 1);
  }

  function handleRemoveNewRows() {
    setEdits(removeRowEdits(edits, selectedRowIndexes));
    setNewRowCount(newRowCount - selectedRowCount);
    setSelection(FIRST_ROW_SELECTION);
  }

  function handleDiscard() {
    setEdits(new Map());
    setNewRowCount(0);
    setIsSqlOpen(false);
  }

  async function handleApply() {
    setIsApplying(true);

    try {
      const appliedCount = await schemaService.applyTableChanges(
        sessionId,
        schema,
        table,
        changes,
        inserts,
      );
      setEdits(new Map());
      setNewRowCount(0);
      setIsSqlOpen(false);
      recordActivity({ kind: "apply", subject: table, rows: appliedCount });
      await reload();
      const isSingleApplied = appliedCount === 1;
      const appliedMessage = isSingleApplied
        ? t("tableData.appliedOne", { count: appliedCount, table })
        : t("tableData.appliedOther", { count: appliedCount, table });
      notifications.success(t("tableData.applied"), appliedMessage, { icon: "applied" });
    } catch (caught) {
      notifications.error(t("tableData.applyFailed"), getErrorMessage(caught));
    } finally {
      setIsApplying(false);
    }
  }

  function handleReload() {
    if (hasChanges) return warnAboutPendingChanges();

    void reload();
  }

  function handleSubmit() {
    if (hasChanges) return warnAboutPendingChanges();

    const filter: TableFilter | null = shouldApplyFilter
      ? { column: selectedColumn ?? "", operator, value }
      : null;

    setSelection(FIRST_ROW_SELECTION);
    applyFilter(filter);
  }

  function handleMenuSelect(id: string) {
    setMenu(null);

    if (!bounds) return;

    const slice = sliceSelection(columns, displayRows, bounds);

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
        toInsertSql(table, slice.columns, slice.rows, engine),
        t("copyAs.sqlDone", { label: selectionLabel }),
      );
    }

    if (id === "copyText") {
      void copyToClipboard(
        toPlainText(slice.rows),
        t("copyAs.textDone", { label: selectionLabel }),
      );
    }

    if (id === "setNull") handleSetNull();
    if (id === "addRow") handleAddRow();
    if (id === "cloneRow") handleCloneRows();

    if (id === "delete") {
      if (isOnlyNewRowsSelected) return handleRemoveNewRows();
      if (hasChanges) return warnAboutPendingChanges();

      setIsConfirmingDelete(true);
    }
  }

  async function handleConfirmDelete() {
    setIsDeleting(true);

    try {
      const keys = toRowKeys(selectedRowIndexes, rows, columns, primaryColumns);
      const deletedCount = await schemaService.deleteTableRows(sessionId, schema, table, keys);
      setIsConfirmingDelete(false);
      setSelection(FIRST_ROW_SELECTION);
      await reload();
      const isSingleDeleted = deletedCount === 1;
      const deletedMessage = isSingleDeleted
        ? t("tableData.deletedOne", { count: deletedCount, table })
        : t("tableData.deletedOther", { count: deletedCount, table });
      notifications.success(t("tableData.deleted"), deletedMessage, { icon: "applied" });
    } catch (caught) {
      notifications.error(t("connectionForm.deleteFailed"), getErrorMessage(caught));
    } finally {
      setIsDeleting(false);
    }
  }

  function handleCopyValues() {
    if (!bounds) return;

    const slice = sliceSelection(columns, displayRows, bounds);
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

  function handleGoToLastPage() {
    if (hasChanges) return warnAboutPendingChanges();

    setSelection(FIRST_ROW_SELECTION);
    void goToLastPage();
  }

  function handleGoToPage(nextPage: number) {
    if (hasChanges) return warnAboutPendingChanges();

    setSelection(FIRST_ROW_SELECTION);
    void goToPage(nextPage);
  }

  function renderGrid() {
    if (isFirstLoad)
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
    if (hasNoRows) return <EmptyState message={t("tableData.noRows")} />;

    return (
      <DataTable
        columns={columns}
        rows={displayRows}
        newRowStart={rows.length}
        selection={selection}
        onSelectionChange={setSelection}
        onOpenMenu={(x, y) => setMenu({ x, y })}
        onCopy={handleCopyValues}
        onPaste={handlePasteValues}
        editableColumns={editableColumns}
        pendingValues={edits}
        onEditCell={handleEditCell}
        sort={sort}
        onToggleSort={canSort ? toggleSort : undefined}
        foreignKeys={foreignKeys}
        onOpenForeignKey={handleOpenForeignKey}
      />
    );
  }

  const jsonPanel = isJsonOpen ? (
    <JsonViewer
      rowLabel={bounds ? describeSelectedRows(bounds, t) : null}
      data={jsonData}
      onCopy={handleCopyJson}
      onClose={() => setIsJsonOpen(false)}
    />
  ) : null;

  return (
    <SplitPaneLayout panel={jsonPanel}>
      <form
        className="flex flex-wrap items-center gap-3 px-6 pt-5 pb-3.5"
        onSubmit={(event) => {
          event.preventDefault();
          handleSubmit();
        }}
      >
        <h1 className="mr-2 text-xl font-semibold tracking-tight">{table}</h1>
        <span className="order-last basis-full pt-1 text-[12.5px] text-dim">{editHint}</span>
        <Select
          label={t("tableData.column")}
          value={selectedColumn ?? ""}
          onChange={setColumn}
          variant="surface"
          isMono
        >
          {columns.map((item) => (
            <option key={item.name}>{item.name}</option>
          ))}
        </Select>
        <Select
          label={t("tableData.operator")}
          value={operator}
          onChange={(next) => setOperator(next as FilterOperator)}
          variant="surface"
        >
          {operators.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </Select>
        <div className="min-w-48 flex-1">
          <Input
            variant="surface"
            aria-label={t("tableData.filterValue")}
            placeholder={
              isListOperator ? t("tableData.listPlaceholder") : t("tableData.valuePlaceholder")
            }
            value={value}
            disabled={isNullOperator}
            onChange={(event) => setValue(event.target.value)}
          />
        </div>
        <Button type="submit" variant="primary" disabled={isLoading}>
          <Icon name="filter" />
          {t("tableData.filter")}
        </Button>
      </form>

      <div className="mx-6 min-h-0 flex-1 rounded-2xl border border-line-strong bg-editor">
        {renderGrid()}
      </div>

      <footer className="flex min-h-16 shrink-0 flex-wrap items-center gap-4 px-6 py-3">
        <span className="font-mono text-xs text-fg-soft">
          {hasNoRows ? (
            t("selection.rowOther", { count: 0 })
          ) : (
            <>
              {t("tableData.rows")}{" "}
              <strong className="font-semibold">
                {firstRowNumber}–{lastRowNumber}
              </strong>
              {totalRows !== null && (
                <span className="text-muted">
                  {" "}
                  {t("pagination.of")} {totalRows.toLocaleString(locale)}
                </span>
              )}
            </>
          )}
        </span>
        <span className="font-mono text-xs text-dim">{statusLabel}</span>
        <span className="flex-1" />
        {hasChanges ? (
          <PendingChangesBar
            count={pendingCount}
            sqlLines={sqlLines}
            isSqlOpen={isSqlOpen}
            isApplying={isApplying}
            onToggleSql={() => setIsSqlOpen(!isSqlOpen)}
            onDiscard={handleDiscard}
            onApply={() => void handleApply()}
          />
        ) : (
          <span className="text-xs text-dim">{t("tableData.noPending")}</span>
        )}
        <Pagination
          page={page + 1}
          totalPages={totalPages}
          hasPrevious={hasPreviousPage}
          hasNext={hasNextPage}
          isDisabled={isLoading}
          onPrevious={() => handleGoToPage(page - 1)}
          onNext={() => handleGoToPage(page + 1)}
          onLast={handleGoToLastPage}
        />
        <Button
          isActive={isJsonOpen}
          aria-pressed={isJsonOpen}
          onClick={() => setIsJsonOpen(!isJsonOpen)}
        >
          <Icon name="braces" />
          {t("query.viewJson")}
        </Button>
        {canEdit && <IconButton icon="plus" label={t("tableData.addRow")} onClick={handleAddRow} />}
        <IconButton icon="refresh" label={t("tableData.reload")} onClick={handleReload} />
      </footer>
      {menu && (
        <ContextMenu
          title={menuTitle}
          x={menu.x}
          y={menu.y}
          entries={menuEntries}
          onSelect={handleMenuSelect}
          onClose={() => setMenu(null)}
        />
      )}

      {isConfirmingDelete && (
        <Modal
          title={`${deleteLabel}?`}
          onClose={() => setIsConfirmingDelete(false)}
          actions={
            <>
              <Button onClick={() => setIsConfirmingDelete(false)} disabled={isDeleting}>
                {t("common.cancel")}
              </Button>
              <Button
                variant="danger"
                isLoading={isDeleting}
                onClick={() => void handleConfirmDelete()}
              >
                {t("tableData.delete")}
              </Button>
            </>
          }
        >
          <p className="text-sm text-fg-soft">
            {isSingleRowSelected
              ? t("tableData.deleteConfirmOne")
              : t("tableData.deleteConfirmOther")}{" "}
            <strong className="font-mono text-fg">{table}</strong>. {t("tableAction.irreversible")}
          </p>
        </Modal>
      )}
    </SplitPaneLayout>
  );
}
