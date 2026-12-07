import { Input } from "@/components/atoms/Input";
import { Select } from "@/components/atoms/Select";
import { FormField } from "@/components/molecules/FormField";
import { useTranslation } from "@/hooks/useTranslation";
import type { Consistency } from "@/types/generated/Consistency";
import type { ConnectionFormValues } from "./useConnectionForm";

type ClusterFieldsProps = {
  values: ConnectionFormValues;
  setValue: <Key extends keyof ConnectionFormValues>(
    key: Key,
    value: ConnectionFormValues[Key],
  ) => void;
};

const CONSISTENCY_LABELS: Record<Consistency, string> = {
  localQuorum: "LOCAL_QUORUM",
  localOne: "LOCAL_ONE",
  one: "ONE",
  two: "TWO",
  three: "THREE",
  quorum: "QUORUM",
  all: "ALL",
};

export function ClusterFields({ values, setValue }: ClusterFieldsProps) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-4">
      <FormField label={t("cluster.consistency")} htmlFor="consistency">
        <Select
          id="consistency"
          label={t("cluster.consistency")}
          value={values.consistency}
          onChange={(value) => setValue("consistency", value as Consistency)}
          isMono
        >
          {Object.entries(CONSISTENCY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <span className="text-xs text-muted">{t("cluster.consistencyHint")}</span>
      </FormField>
      <FormField label={t("cluster.datacenter")} htmlFor="datacenter" isOptional>
        <Input
          variant="form"
          id="datacenter"
          isMono
          autoComplete="off"
          placeholder={t("cluster.datacenterPlaceholder")}
          value={values.datacenter}
          onChange={(event) => setValue("datacenter", event.target.value)}
        />
      </FormField>
    </div>
  );
}
