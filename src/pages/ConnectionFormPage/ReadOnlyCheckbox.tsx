import { Checkbox } from "@/components/atoms/Checkbox";
import { useTranslation } from "@/hooks/useTranslation";

type ReadOnlyCheckboxProps = {
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
};

export function ReadOnlyCheckbox({ isChecked, onChange }: ReadOnlyCheckboxProps) {
  const { t } = useTranslation();

  return (
    <Checkbox isChecked={isChecked} onChange={onChange}>
      <span className="flex flex-col gap-0.5">
        <span>{t("connectionForm.readOnly")}</span>
        <span className="text-xs text-muted">{t("connectionForm.readOnlyHint")}</span>
      </span>
    </Checkbox>
  );
}
