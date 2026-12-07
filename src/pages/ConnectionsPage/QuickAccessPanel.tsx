import { BeveledPanel } from "@/components/molecules/BeveledPanel";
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
    <BeveledPanel>
      <div className="px-[17px] py-[15px]">
        <span className="text-3xs font-semibold tracking-caps text-fg-soft uppercase">
          {t("quickAccess.title")}
        </span>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          {tables.map((item) => (
            <button
              key={`${item.connectionId}:${item.table}`}
              type="button"
              title={`${item.table} · ${item.connectionName}`}
              onClick={() => onOpen(item)}
              className="flex items-center gap-2.5 rounded-[11px] border border-line bg-field px-3 py-[11px] text-left hover:border-line-hover hover:bg-hover"
            >
              <span className="flex text-accent-strong">
                <Icon name="table" size="sm" />
              </span>
              <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-fg-soft">
                {item.table}
              </span>
            </button>
          ))}
        </div>
      </div>
    </BeveledPanel>
  );
}
