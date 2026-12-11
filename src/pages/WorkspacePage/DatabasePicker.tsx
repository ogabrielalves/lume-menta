import { useCallback } from "react";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { Select } from "@/components/atoms/Select";
import { Spinner } from "@/components/atoms/Spinner";
import { useAsyncData } from "@/hooks/useAsyncData";
import { useTranslation } from "@/hooks/useTranslation";
import * as schemaService from "@/services/schemaService";

export type DatabasePickerProps = {
  sessionId: string;
  value: string;
  onSelect: (database: string) => void;
};

export function DatabasePicker({ sessionId, value, onSelect }: DatabasePickerProps) {
  const { t } = useTranslation();
  const load = useCallback(() => schemaService.listDatabases(sessionId), [sessionId]);
  const { data, error, isLoading } = useAsyncData(load);

  if (isLoading) return <Spinner />;
  if (error) return <ErrorMessage message={error} />;

  return (
    <Select label={t("workspace.database")} value={value} onChange={onSelect} isMono>
      <option value="" disabled>
        {t("workspace.chooseDatabase")}
      </option>
      {(data ?? []).map((database) => (
        <option key={database} value={database}>
          {database}
        </option>
      ))}
    </Select>
  );
}
