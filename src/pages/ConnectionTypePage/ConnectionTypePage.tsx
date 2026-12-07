import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { SearchInput } from "@/components/molecules/SearchInput";
import { Dialog } from "@/components/organisms/Dialog";
import { DatabaseIcon } from "@/components/particles/DatabaseIcon";
import { Icon } from "@/components/particles/Icon";
import { useTranslation } from "@/hooks/useTranslation";
import { useNavigationStore } from "@/stores/navigationStore";
import { cx } from "@/utils/classNames";
import { DEFAULT_ENGINE, ENGINES, getEngineInfo, isEngineAvailable } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";

type DetailStatProps = {
  label: string;
  value: string;
};

function DetailStat({ label, value }: DetailStatProps) {
  return (
    <div className="flex flex-1 flex-col gap-1 border-r border-line px-4 py-3 last:border-r-0">
      <span className="text-3xs font-semibold tracking-caps text-muted uppercase">{label}</span>
      <span className="font-mono text-[15px] font-semibold">{value}</span>
    </div>
  );
}

export function ConnectionTypePage() {
  const goTo = useNavigationStore((state) => state.goTo);
  const { t } = useTranslation();
  const [selectedEngine, setSelectedEngine] = useState<DatabaseEngine>(DEFAULT_ENGINE);
  const [query, setQuery] = useState("");

  const normalizedQuery = query.trim().toLowerCase();
  const visibleTypes = ENGINES.filter((type) => type.name.toLowerCase().includes(normalizedQuery));
  const hasNoResults = visibleTypes.length === 0;
  const selected = getEngineInfo(selectedEngine);
  const isSelectedAvailable = isEngineAvailable(selected.engine);
  const portLabel = selected.isFileBased ? t("engineType.file") : String(selected.defaultPort);
  const statusLabel = isSelectedAvailable ? t("engineType.available") : t("engineType.comingSoon");
  const driverNote = isSelectedAvailable
    ? t("engineType.driverInstalled", { driver: selected.driver })
    : t("engineType.driverUnavailable", { name: selected.name });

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
      width="md"
      onClose={handleCancel}
      headerExtra={
        <span className="pt-1 font-mono text-xs text-dim">
          {t("engineType.count", { count: ENGINES.length })}
        </span>
      }
      footer={
        <>
          <span className="flex-1 text-xs text-muted">{t("engineType.footerHint")}</span>
          <Button variant="secondary" onClick={handleCancel}>
            {t("common.cancel")}
          </Button>
          <Button variant="primary" size="lg" onClick={handleContinue}>
            {t("engineType.configure")}
            <Icon name="arrow" />
          </Button>
        </>
      }
    >
      <div className="grid min-h-[380px] grid-cols-[minmax(0,320px)_minmax(0,1fr)] gap-5 p-6">
        <div className="flex min-h-0 flex-col gap-3">
          <SearchInput label={t("engineType.search")} value={query} onChange={setQuery} />
          <div
            role="listbox"
            aria-label={t("engineType.list")}
            className="flex flex-1 flex-col gap-0.5 overflow-auto rounded-lg border border-line bg-field p-1"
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
                    "flex min-h-[58px] items-center gap-3 rounded-md border-0 px-3 py-2 text-left",
                    isSelected ? "bg-card text-fg" : "bg-transparent text-fg-soft hover:bg-hover",
                  )}
                >
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-card">
                    <DatabaseIcon engine={type.engine} size={20} />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="text-[13px] font-semibold">{type.name}</span>
                    <span className="text-2xs text-dim">{t(type.category)}</span>
                  </span>
                  <span className="font-mono text-2xs text-dim">
                    {type.isFileBased ? t("engineType.file") : type.defaultPort}
                  </span>
                </button>
              );
            })}
            {hasNoResults && (
              <p className="px-3 py-2 text-xs text-muted">{t("engineType.noResults")}</p>
            )}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-5 rounded-lg border border-line bg-card p-6">
          <div className="flex items-center gap-4">
            <span className="flex size-16 items-center justify-center rounded-xl border border-line-strong bg-field">
              <DatabaseIcon engine={selected.engine} size={36} />
            </span>
            <div className="flex flex-col gap-0.5">
              <span className="text-[32px] leading-none font-bold tracking-tighter">
                {selected.name}
              </span>
              <span className="text-xs text-muted">{t(selected.category)}</span>
            </div>
          </div>
          <div className="flex rounded-lg border border-line bg-field">
            <DetailStat label={t("engineType.defaultPort")} value={portLabel} />
            <DetailStat label="Driver" value={selected.driver} />
            <DetailStat label={t("engineType.status")} value={statusLabel} />
          </div>
          <div className="flex-1" />
          <p className="flex items-center gap-2 border-t border-line pt-4 text-xs text-muted">
            <Icon name="book" />
            {driverNote}
          </p>
        </div>
      </div>
    </Dialog>
  );
}
