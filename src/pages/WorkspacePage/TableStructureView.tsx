import { useCallback, useMemo, useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Button } from "@/components/atoms/Button";
import { Checkbox } from "@/components/atoms/Checkbox";
import { EmptyState } from "@/components/atoms/EmptyState";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { IconButton } from "@/components/atoms/IconButton";
import { Spinner } from "@/components/atoms/Spinner";
import { SearchInput } from "@/components/molecules/SearchInput";
import { Icon } from "@/components/particles/Icon";
import { useAsyncData } from "@/hooks/useAsyncData";
import { useCopyToClipboard } from "@/hooks/useCopyToClipboard";
import * as schemaService from "@/services/schemaService";
import { getErrorMessage } from "@/services/tauri";
import { useNotifications } from "@/hooks/useNotifications";
import type { TableStructure } from "@/types/generated/TableStructure";
import { cx } from "@/utils/classNames";
import { useSqlContext } from "@/hooks/useSqlContext";
import { useTranslation } from "@/hooks/useTranslation";
import type { MessageKey } from "@/locales";

type Section = "columns" | "indexes" | "relations" | "triggers";

type TableStructureViewProps = {
  sessionId: string;
  table: string;
  onBack: () => void;
  onOpenDiagram: () => void;
};

const SECTIONS: Section[] = ["columns", "indexes", "relations", "triggers"];

const SECTION_LABELS: Record<Section, MessageKey> = {
  columns: "structure.columns",
  indexes: "structure.indexes",
  relations: "structure.relations",
  triggers: "structure.triggers",
};

const EMPTY_MESSAGES: Record<Section, MessageKey> = {
  columns: "structure.emptyColumns",
  indexes: "structure.emptyIndexes",
  relations: "structure.emptyRelations",
  triggers: "structure.emptyTriggers",
};
const HEADER_CELL =
  "h-10 border-b border-line bg-panel px-4 text-left text-3xs font-semibold tracking-caps text-muted uppercase";
const MONO_CELL = "h-11 border-b border-line px-4 font-mono text-xs";

function countOf(structure: TableStructure, section: Section): number {
  const counts: Record<Section, number> = {
    columns: structure.columns.length,
    indexes: structure.indexes.length,
    relations: structure.relations.length,
    triggers: structure.triggers.length,
  };

  return counts[section];
}

type SectionTableProps = { structure: TableStructure; section: Section; columnFilter: string };

function SectionTable({ structure, section, columnFilter }: SectionTableProps) {
  const { t } = useTranslation();
  const query = columnFilter.trim().toLowerCase();
  const columns = structure.columns.filter(
    (column) =>
      column.name.toLowerCase().includes(query) || column.typeName.toLowerCase().includes(query),
  );

  if (section === "columns") {
    const foreignColumns = new Set(structure.relations.map((relation) => relation.fromColumn));

    return (
      <table className="w-full min-w-4xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className={cx(HEADER_CELL, "pl-5")}>{t("structure.name")}</th>
            <th className={HEADER_CELL}>{t("structure.type")}</th>
            <th className={cx(HEADER_CELL, "text-center")}>{t("structure.nullable")}</th>
            <th className={HEADER_CELL}>{t("structure.default")}</th>
            <th className={HEADER_CELL}>{t("structure.comment")}</th>
            <th className={cx(HEADER_CELL, "text-center")}>{t("structure.primaryKey")}</th>
            <th className={cx(HEADER_CELL, "text-center")}>{t("structure.foreignKey")}</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => {
            const isForeign = foreignColumns.has(column.name);

            return (
              <tr key={column.name} className="hover:bg-hover">
                <td className={cx(MONO_CELL, "pl-5 text-[13px] font-semibold text-fg")}>
                  {column.name}
                </td>
                <td className="border-b border-line px-4">
                  <span className="font-mono text-xs text-sky">{column.typeName}</span>
                </td>
                <td className="border-b border-line text-center">
                  <Checkbox
                    isChecked={column.isNullable}
                    isReadOnly
                    label={t("structure.isNullable", { name: column.name })}
                  />
                </td>
                <td className={cx(MONO_CELL, column.defaultValue ? "text-fg" : "text-dim")}>
                  {column.defaultValue ?? "(NULL)"}
                </td>
                <td className={cx(MONO_CELL, column.comment ? "text-fg-soft" : "text-dim")}>
                  {column.comment ?? "(NULL)"}
                </td>
                <td className="border-b border-line text-center">
                  <Checkbox
                    isChecked={column.isPrimary}
                    isReadOnly
                    label={t("structure.isPrimary", { name: column.name })}
                  />
                </td>
                <td className="border-b border-line text-center">
                  <Checkbox
                    isChecked={isForeign}
                    isReadOnly
                    label={t("structure.isForeign", { name: column.name })}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    );
  }

  if (section === "indexes") {
    return (
      <table className="w-full min-w-3xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className={cx(HEADER_CELL, "pl-5")}>{t("structure.name")}</th>
            <th className={HEADER_CELL}>{t("structure.type")}</th>
            <th className={HEADER_CELL}>{t("structure.definition")}</th>
          </tr>
        </thead>
        <tbody>
          {structure.indexes.map((index) => (
            <tr key={index.name} className="hover:bg-hover">
              <td className={cx(MONO_CELL, "pl-5 text-[13px] font-semibold text-fg")}>
                {index.name}
              </td>
              <td className="border-b border-line px-4">
                <Badge variant={index.isPrimary ? "accent" : index.isUnique ? "sky" : "neutral"}>
                  {index.isPrimary ? "PRIMARY" : index.isUnique ? "UNIQUE" : "INDEX"}
                </Badge>
              </td>
              <td className={MONO_CELL}>{index.definition}</td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  if (section === "relations") {
    return (
      <table className="w-full min-w-3xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            <th className={cx(HEADER_CELL, "pl-5")}>Constraint</th>
            <th className={HEADER_CELL}>{t("tableData.column")}</th>
            <th className={HEADER_CELL}>{t("structure.references")}</th>
          </tr>
        </thead>
        <tbody>
          {structure.relations.map((relation, index) => (
            <tr key={`${relation.name}-${index}`} className="hover:bg-hover">
              <td className={cx(MONO_CELL, "pl-5 text-[13px] font-semibold text-fg")}>
                {relation.name}
              </td>
              <td className={MONO_CELL}>{relation.fromColumn}</td>
              <td className={cx(MONO_CELL, "text-accent-strong")}>
                {relation.toTable}.{relation.toColumn}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <table className="w-full min-w-3xl border-separate border-spacing-0 text-sm">
      <thead>
        <tr>
          <th className={cx(HEADER_CELL, "pl-5")}>{t("structure.name")}</th>
          <th className={HEADER_CELL}>{t("structure.definition")}</th>
        </tr>
      </thead>
      <tbody>
        {structure.triggers.map((trigger) => (
          <tr key={trigger.name} className="hover:bg-hover">
            <td className={cx(MONO_CELL, "pl-5 text-[13px] font-semibold text-fg")}>
              {trigger.name}
            </td>
            <td className={MONO_CELL}>{trigger.definition}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function TableStructureView({
  sessionId,
  table,
  onBack,
  onOpenDiagram,
}: TableStructureViewProps) {
  const { schema } = useSqlContext();
  const load = useCallback(
    () => schemaService.describeTable(sessionId, schema, table),
    [sessionId, schema, table],
  );
  const { data: structure, error, isLoading, reload } = useAsyncData(load);
  const copyToClipboard = useCopyToClipboard();
  const notifications = useNotifications();
  const { t } = useTranslation();
  const [section, setSection] = useState<Section>("columns");
  const [columnFilter, setColumnFilter] = useState("");

  const sectionCount = useMemo(
    () => (structure ? countOf(structure, section) : 0),
    [structure, section],
  );
  const isSectionEmpty = sectionCount === 0;

  async function handleCopyDdl() {
    try {
      const ddl = await schemaService.getTableDdl(sessionId, schema, table);
      await copyToClipboard(ddl, t("structure.ddlCopied"));
    } catch (caught) {
      notifications.error(t("structure.ddlCopyFailed"), getErrorMessage(caught));
    }
  }

  function renderContent() {
    if (isLoading)
      return (
        <div className="px-6">
          <Spinner />
        </div>
      );
    if (error)
      return (
        <div className="px-6">
          <ErrorMessage message={error} />
        </div>
      );
    if (!structure) return null;
    if (isSectionEmpty) return <EmptyState message={t(EMPTY_MESSAGES[section])} />;

    return (
      <div className="mx-6 mb-6 shrink-0 overflow-auto rounded-lg border border-line bg-card">
        <SectionTable structure={structure} section={section} columnFilter={columnFilter} />
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 animate-fade-up flex-col overflow-auto bg-dotgrid">
      <div className="flex flex-wrap items-center gap-3 px-6 pt-5">
        <IconButton icon="back" label={t("structure.backToData")} onClick={onBack} />
        <div className="flex flex-col gap-0.5">
          <span className="flex items-center gap-1.5 text-3xs font-semibold tracking-caps text-muted uppercase">
            <span className="size-1 bg-accent-strong" />
            {t("structure.title")}
          </span>
          <h1 className="flex items-baseline gap-2 text-4xl leading-none font-bold tracking-tighter">
            {table}
            <span className="font-mono text-xs font-normal tracking-normal text-dim">{schema}</span>
          </h1>
        </div>
        <span className="flex-1" />
        <Button onClick={onBack}>{t("tableMenu.data")}</Button>
      </div>

      <div
        role="tablist"
        aria-label={t("structure.sections")}
        className="flex gap-1 overflow-x-auto border-b border-line px-6 pt-2"
      >
        {SECTIONS.map((item) => {
          const isSelected = item === section;

          return (
            <button
              key={item}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => setSection(item)}
              className={cx(
                "h-10 border-0 border-b-2 bg-transparent px-4 text-[13px] whitespace-nowrap",
                isSelected
                  ? "border-accent-strong font-semibold text-fg"
                  : "border-transparent font-medium text-muted",
              )}
            >
              {t(SECTION_LABELS[item])}
              {structure && (
                <span className="ml-1.5 font-mono text-2xs text-muted">
                  {countOf(structure, item)}
                </span>
              )}
            </button>
          );
        })}
        <button
          type="button"
          role="tab"
          aria-selected={false}
          onClick={onOpenDiagram}
          className="flex h-10 items-center gap-2 border-0 border-b-2 border-transparent bg-transparent px-4 text-[13px] font-medium whitespace-nowrap text-muted"
        >
          {t("structure.erDiagram")}
          <Icon name="external" size="sm" />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3 px-6 py-5">
        <div className="min-w-72 max-w-xl flex-1">
          <SearchInput
            label={t("structure.filterColumns")}
            value={columnFilter}
            onChange={setColumnFilter}
            variant="surface"
          />
        </div>
        <span className="flex-1" />
        <IconButton icon="refresh" label={t("structure.refresh")} onClick={reload} />
        <Button onClick={() => void handleCopyDdl()}>
          <Icon name="copy" />
          {t("structure.copyCreate")}
        </Button>
      </div>

      {renderContent()}
    </div>
  );
}
