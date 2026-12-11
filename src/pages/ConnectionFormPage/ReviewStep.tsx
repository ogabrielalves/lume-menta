import { Button } from "@/components/atoms/Button";
import { Icon } from "@/components/particles/Icon";
import { useTranslation } from "@/hooks/useTranslation";
import { CONNECTION_COLORS } from "@/utils/constants";
import { getEngineInfo } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";
import { isCassandra } from "@/utils/sql";
import type { StepId } from "./steps";
import { SummaryCard } from "./SummaryCard";
import type { ConnectionFormValues } from "./useConnectionForm";

type ReviewStepProps = {
  engine: DatabaseEngine;
  values: ConnectionFormValues;
  hasStoredPassword: boolean;
  isTesting: boolean;
  canTest: boolean;
  onTest: () => void;
  onEdit: (id: StepId) => void;
};

const EMPTY_VALUE = "—";

export function ReviewStep({
  engine,
  values,
  hasStoredPassword,
  isTesting,
  canTest,
  onTest,
  onEdit,
}: ReviewStepProps) {
  const { t } = useTranslation();
  const isFileBased = getEngineInfo(engine).isFileBased;
  const hasPassword = values.password.length > 0 || hasStoredPassword;
  const databaseLabel = isCassandra(engine) ? "Keyspace" : t("connectionForm.database");
  const databaseName = values.shouldShowAllDatabases
    ? t("connectionForm.allDatabases").toLowerCase()
    : values.database || EMPTY_VALUE;
  const targetRows = isFileBased
    ? [{ label: t("engineType.file"), value: values.database || EMPTY_VALUE }]
    : [
        { label: "Host", value: `${values.host}:${values.port}` },
        { label: databaseLabel, value: databaseName },
      ];
  const serverRows = [
    { label: t("connectionForm.summaryName"), value: values.name || EMPTY_VALUE },
    ...targetRows,
  ];
  const savedPasswordLabel = values.shouldSavePassword
    ? t("connectionForm.passwordStored")
    : t("connectionForm.passwordNotStored");
  const accessMode = values.isReadOnly
    ? t("connectionForm.modeReadOnly")
    : t("connectionForm.modeReadWrite");
  const credentialRows = [
    { label: t("connectionForm.user"), value: values.user || EMPTY_VALUE },
    { label: t("connectionForm.password"), value: hasPassword ? savedPasswordLabel : EMPTY_VALUE },
    { label: t("connectionForm.mode"), value: accessMode },
  ];
  const sshAddress = values.sshHost ? `${values.sshHost}:${values.sshPort}` : EMPTY_VALUE;
  const sshSummary = values.isSshEnabled ? sshAddress : t("connectionForm.disabled");
  const securityRows = [
    {
      label: "TLS / SSL",
      value: values.isSslEnabled ? t("connectionForm.enabled") : t("connectionForm.disabled"),
    },
    { label: t("connectionForm.sshTunnel"), value: sshSummary },
  ];
  const selectedColor = CONNECTION_COLORS.find((color) => color.value === values.color);
  const colorName = selectedColor ? t(selectedColor.label).toLowerCase() : EMPTY_VALUE;
  const identificationRows = [
    { label: t("connectionForm.summaryColor"), value: colorName, color: values.color },
    { label: t("tags.title"), value: values.tags.join(", ").toUpperCase() || EMPTY_VALUE },
  ];
  const identificationStep = isFileBased ? "server" : "credentials";

  return (
    <>
      <div className="flex min-w-0 flex-col gap-3.5">
        <SummaryCard
          title={t("connectionForm.server")}
          rows={serverRows}
          onEdit={() => onEdit("server")}
        />
        {!isFileBased && (
          <SummaryCard
            title={t("connectionForm.credentials")}
            rows={credentialRows}
            onEdit={() => onEdit("credentials")}
          />
        )}
      </div>

      <div className="flex min-w-0 flex-col gap-3.5">
        {!isFileBased && (
          <SummaryCard
            title={t("connectionForm.security")}
            rows={securityRows}
            onEdit={() => onEdit("security")}
          />
        )}
        <SummaryCard
          title={t("connectionForm.identification")}
          rows={identificationRows}
          onEdit={() => onEdit(identificationStep)}
        />
        <Button size="lg" isFullWidth isLoading={isTesting} disabled={!canTest} onClick={onTest}>
          <Icon name="bolt" />
          {t("connectionForm.test")}
        </Button>
      </div>
    </>
  );
}
