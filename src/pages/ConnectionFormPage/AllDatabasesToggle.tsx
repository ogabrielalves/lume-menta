import { Switch } from "@/components/atoms/Switch";
import { useTranslation } from "@/hooks/useTranslation";

type AllDatabasesToggleProps = {
  isOn: boolean;
  onToggle: () => void;
};

export function AllDatabasesToggle({ isOn, onToggle }: AllDatabasesToggleProps) {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-4 py-1.5">
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <span id="all-databases" className="text-sm">
          {t("connectionForm.showAllDatabases")}
        </span>
        <span className="text-[12.5px] text-dim">{t("connectionForm.showAllDatabasesHint")}</span>
      </div>
      <Switch isOn={isOn} labelledBy="all-databases" onToggle={onToggle} />
    </div>
  );
}
