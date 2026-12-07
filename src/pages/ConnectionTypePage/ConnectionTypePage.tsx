import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/atoms/Button";
import { SearchInput } from "@/components/molecules/SearchInput";
import { SegmentedControl } from "@/components/molecules/SegmentedControl";
import { Dialog } from "@/components/organisms/Dialog";
import { DatabaseIcon } from "@/components/particles/DatabaseIcon";
import { Icon } from "@/components/particles/Icon";
import { useTranslation } from "@/hooks/useTranslation";
import { useNavigationStore } from "@/stores/navigationStore";
import { cx } from "@/utils/classNames";
import { DEFAULT_ENGINE, ENGINES, getEngineInfo, isEngineAvailable } from "@/utils/engines";
import type { DatabaseEngine, EngineInfo } from "@/utils/engines";
import type { MessageKey } from "@/locales";

type EngineFilter = "all" | "relational" | "documents" | "keyValue" | "file";

type DetailStatProps = {
  label: string;
  children: ReactNode;
};

const FILTER_LABELS: Record<EngineFilter, MessageKey> = {
  all: "engineType.filterAll",
  relational: "engine.relational",
  documents: "engine.documents",
  keyValue: "engine.keyValue",
  file: "engineType.filterFile",
};

const FILTERS = Object.keys(FILTER_LABELS) as EngineFilter[];

function matchesFilter(engine: EngineInfo, filter: EngineFilter): boolean {
  const isRelational =
    engine.category === "engine.relational" || engine.category === "engine.relationalFile";

  if (filter === "relational") return isRelational;
  if (filter === "documents") return engine.category === "engine.documents";
  if (filter === "keyValue") return engine.category === "engine.keyValue";
  if (filter === "file") return engine.isFileBased;

  return true;
}

function DetailStat({ label, children }: DetailStatProps) {
  return (
    <div className="flex flex-col gap-1.5 border-r border-line px-6 py-4">
      <span className="font-mono text-2xs font-medium tracking-[0.12em] text-dim uppercase">
        {label}
      </span>
      <span className="flex items-center gap-2 font-mono text-base font-semibold">{children}</span>
    </div>
  );
}

export function ConnectionTypePage() {
  const goTo = useNavigationStore((state) => state.goTo);
  const { t } = useTranslation();
  const [selectedEngine, setSelectedEngine] = useState<DatabaseEngine>(DEFAULT_ENGINE);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<EngineFilter>("all");

  const normalizedQuery = query.trim().toLowerCase();
  const visibleTypes = ENGINES.filter(
    (type) => type.name.toLowerCase().includes(normalizedQuery) && matchesFilter(type, filter),
  );
  const hasNoResults = visibleTypes.length === 0;
  const selected = getEngineInfo(selectedEngine);
  const isSelectedAvailable = isEngineAvailable(selected.engine);
  const portLabel = selected.isFileBased ? t("engineType.file") : String(selected.defaultPort);
  const statusLabel = isSelectedAvailable ? t("engineType.available") : t("engineType.comingSoon");
  const driverNote = isSelectedAvailable
    ? t("engineType.driverInstalled", { driver: selected.driver })
    : t("engineType.driverUnavailable", { name: selected.name });
  const filterOptions = FILTERS.map((value) => ({ value, label: t(FILTER_LABELS[value]) }));

  function handleCancel() {
    goTo({ name: "connections" });
  }

  function handleContinue() {
    goTo({ name: "connectionForm", engine: selectedEngine, editing: null, prefill: null });
  }

  return (
    <Dialog
      eyebrow={t("engineType.step")}
      title={t("engineType.title")}
      description={t("engineType.description")}
      step={{ current: 1, total: 2 }}
      onClose={handleCancel}
      footer={
        <>
          <span className="min-w-0 flex-[1_1_320px] text-[13px] text-dim">
            {t("engineType.footerHint")}
          </span>
          <Button onClick={handleCancel}>{t("common.cancel")}</Button>
          <Button variant="primary" onClick={handleContinue}>
            <Icon name="arrow" />
            {t("engineType.configure")}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5 px-[30px] py-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="w-80">
            <SearchInput
              label={t("engineType.search")}
              value={query}
              onChange={setQuery}
              variant="surface"
            />
          </div>
          <div className="flex items-center gap-3.5">
            <SegmentedControl
              label={t("engineType.filter")}
              options={filterOptions}
              value={filter}
              onChange={(value) => setFilter(value as EngineFilter)}
            />
            <span className="font-mono text-xs text-dim">
              {t("engineType.count", { count: visibleTypes.length })}
            </span>
          </div>
        </div>

        <div
          role="listbox"
          aria-label={t("engineType.list")}
          className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4"
        >
          {visibleTypes.map((type) => {
            const isSelected = type.engine === selectedEngine;

            return (
              <button
                key={type.engine}
                type="button"
                role="option"
                aria-selected={isSelected}
                onClick={() => setSelectedEngine(type.engine)}
                onDoubleClick={handleContinue}
                className={cx(
                  "flex flex-col gap-[18px] rounded-[22px] border p-5 text-left text-fg",
                  isSelected
                    ? "border-accent-strong/50 bg-accent-soft shadow-ring"
                    : "border-line bg-card shadow-card hover:border-line-strong hover:bg-hover",
                )}
              >
                <span className="flex items-center justify-between">
                  <DatabaseIcon engine={type.engine} size={30} />
                  <span className="flex items-center gap-2.5">
                    <span className="font-mono text-xs font-medium text-dim">
                      {type.isFileBased ? t("engineType.file") : type.defaultPort}
                    </span>
                    {isSelected && (
                      <span className="flex text-accent-strong">
                        <Icon name="okCircle" size="lg" />
                      </span>
                    )}
                  </span>
                </span>
                <span className="flex flex-col gap-[3px]">
                  <span className="text-[17px] font-semibold">{type.name}</span>
                  <span className="text-[12.5px] text-dim">{t(type.category)}</span>
                </span>
              </button>
            );
          })}
          {hasNoResults && (
            <p className="col-span-full py-6 text-center text-[13px] text-muted">
              {t("engineType.noResults")}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-stretch rounded-[22px] border border-line bg-card shadow-card">
          <DetailStat label={t("engineType.defaultPort")}>{portLabel}</DetailStat>
          <DetailStat label="Driver">{selected.driver}</DetailStat>
          <DetailStat label={t("engineType.status")}>
            <span
              className={cx(
                "size-2 rounded-full",
                isSelectedAvailable ? "bg-accent-strong" : "bg-warn",
              )}
            />
            {statusLabel}
          </DetailStat>
          <p className="flex flex-[1_1_260px] items-center justify-end gap-2.5 px-6 py-4 text-[13px] text-dim">
            <Icon name="info" />
            {driverNote}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
