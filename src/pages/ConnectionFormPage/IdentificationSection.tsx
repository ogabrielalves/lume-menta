import { ColorPicker } from "@/components/molecules/ColorPicker";
import { useTranslation } from "@/hooks/useTranslation";
import { CONNECTION_COLORS } from "@/utils/constants";
import { ConnectionPreview } from "./ConnectionPreview";
import { Section } from "./Section";
import { TagPicker } from "./TagPicker";
import type { ConnectionFormValues, SetConnectionValue } from "./useConnectionForm";

type IdentificationSectionProps = {
  target: string;
  values: ConnectionFormValues;
  setValue: SetConnectionValue;
};

export function IdentificationSection({ target, values, setValue }: IdentificationSectionProps) {
  const { t } = useTranslation();

  return (
    <Section icon="pencil" title={t("connectionForm.identification")}>
      <div className="flex flex-col gap-2">
        <span className="font-mono text-2xs font-medium tracking-[0.12em] text-dim uppercase">
          {t("connectionForm.color")}
        </span>
        <ColorPicker
          label={t("connectionForm.color")}
          colors={CONNECTION_COLORS.map((color) => ({ ...color, label: t(color.label) }))}
          value={values.color}
          onChange={(color) => setValue("color", color)}
        />
      </div>
      <TagPicker tags={values.tags} onChange={(tags) => setValue("tags", tags)} />
      <ConnectionPreview
        name={values.name}
        target={target}
        color={values.color}
        tags={values.tags}
      />
    </Section>
  );
}
