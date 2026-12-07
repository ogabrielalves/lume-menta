import { GlassPanel } from "@/components/molecules/GlassPanel";
import { Icon } from "@/components/particles/Icon";
import type { RecentTable } from "@/utils/activity";
import { useTranslation } from "@/hooks/useTranslation";

type QuickAccessPanelProps = {
  tables: RecentTable[];
  onOpen: (table: RecentTable) => void;
};

export function QuickAccessPanel({ tables, onOpen }: QuickAccessPanelProps) {
  const { t } = useTranslation();

  return (
    <GlassPanel>
      <div className="px-[22px] pt-5 pb-[22px]">
        <h2 className="font-mono text-2xs font-medium tracking-caps text-dim uppercase">
          {t("quickAccess.title")}
        </h2>
        <div className="mt-3.5 grid grid-cols-2 gap-2.5">
          {tables.map((item) => (
            <button
              key={`${item.connectionId}:${item.table}`}
              type="button"
              title={`${item.table} · ${item.connectionName}`}
              onClick={() => onOpen(item)}
              className="flex h-11 items-center gap-2.5 rounded-xl border border-line-strong bg-chip px-3.5 text-left hover:border-line-hover hover:bg-hover"
            >
              <span className="flex w-6 justify-center text-warn">
                <Icon name="table" />
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-[13px] font-medium text-fg">
                {item.table}
              </span>
            </button>
          ))}
        </div>
      </div>
    </GlassPanel>
  );
}
