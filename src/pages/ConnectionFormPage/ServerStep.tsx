import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { useTranslation } from "@/hooks/useTranslation";
import { getEngineInfo } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";
import { isCassandra, isMysql } from "@/utils/sql";
import { AllDatabasesToggle } from "./AllDatabasesToggle";
import { ClusterFields } from "./ClusterFields";
import { IdentificationSection } from "./IdentificationSection";
import { InfoNote } from "./InfoNote";
import { ReadOnlyCheckbox } from "./ReadOnlyCheckbox";
import { Section } from "./Section";
import type { ConnectionFormValues, SetConnectionValue } from "./useConnectionForm";

type ServerStepProps = {
  engine: DatabaseEngine;
  values: ConnectionFormValues;
  setValue: SetConnectionValue;
};

function buildConnectionString(engine: DatabaseEngine, values: ConnectionFormValues): string {
  const isFileBased = getEngineInfo(engine).isFileBased;

  if (isFileBased) return `${engine}://${values.database}`;

  const hasUser = values.user.length > 0;
  const credentials = hasUser ? `${values.user}:•••@` : "";
  const hasDatabase = values.database.length > 0 && !values.shouldShowAllDatabases;
  const database = hasDatabase ? `/${values.database}` : "";

  return `${engine}://${credentials}${values.host}:${values.port}${database}`;
}

export function ServerStep({ engine, values, setValue }: ServerStepProps) {
  const { t } = useTranslation();
  const { name, driver, defaultPort, isFileBased } = getEngineInfo(engine);
  const databaseLabel = isCassandra(engine) ? "Keyspace" : t("connectionForm.database");
  const databasePlaceholder = values.shouldShowAllDatabases
    ? t("connectionForm.allDatabases")
    : t("connectionForm.databasePlaceholder");
  const connectionString = buildConnectionString(engine, values);
  const driverHint = isFileBased
    ? t("engineType.driverInstalled", { driver })
    : t("connectionForm.driverHint", { driver, name, port: defaultPort });

  return (
    <>
      <Section icon="server" title={t("connectionForm.server")}>
        <FormField label={t("connectionForm.name")} htmlFor="connection-name">
          <Input
            variant="form"
            id="connection-name"
            autoFocus
            autoComplete="off"
            placeholder={t("connectionForm.namePlaceholder")}
            value={values.name}
            onChange={(event) => setValue("name", event.target.value)}
          />
        </FormField>
        {isFileBased ? (
          <>
            <FormField label={t("connectionForm.sqlitePath")} htmlFor="database">
              <Input
                variant="form"
                id="database"
                isMono
                autoComplete="off"
                placeholder={t("connectionForm.sqlitePathPlaceholder")}
                value={values.database}
                onChange={(event) => setValue("database", event.target.value)}
              />
            </FormField>
            <ReadOnlyCheckbox
              isChecked={values.isReadOnly}
              onChange={(isChecked) => setValue("isReadOnly", isChecked)}
            />
          </>
        ) : (
          <>
            <div className="grid grid-cols-[minmax(0,1fr)_120px] gap-3.5">
              <FormField label="Host" htmlFor="host">
                <Input
                  variant="form"
                  id="host"
                  isMono
                  autoComplete="off"
                  value={values.host}
                  onChange={(event) => setValue("host", event.target.value)}
                />
              </FormField>
              <FormField label={t("connectionForm.port")} htmlFor="port">
                <Input
                  variant="form"
                  id="port"
                  isMono
                  inputMode="numeric"
                  value={values.port}
                  onChange={(event) => setValue("port", event.target.value.replace(/\D/g, ""))}
                />
              </FormField>
            </div>
            <FormField label={databaseLabel} htmlFor="database">
              <Input
                variant="form"
                id="database"
                isMono
                autoComplete="off"
                placeholder={databasePlaceholder}
                disabled={values.shouldShowAllDatabases}
                value={values.shouldShowAllDatabases ? "" : values.database}
                onChange={(event) => setValue("database", event.target.value)}
              />
            </FormField>
            {isMysql(engine) && (
              <AllDatabasesToggle
                isOn={values.shouldShowAllDatabases}
                onToggle={() => setValue("shouldShowAllDatabases", !values.shouldShowAllDatabases)}
              />
            )}
          </>
        )}
      </Section>

      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-2">
          <span className="font-mono text-2xs font-medium tracking-[0.12em] text-dim uppercase">
            {t("importUrl.label")}
          </span>
          <code
            title={connectionString}
            className="truncate rounded-2xl border border-line-strong bg-editor px-3.5 py-[13px] font-mono text-[13px] text-fg"
          >
            {connectionString}
          </code>
        </div>
        <InfoNote icon="book" text={driverHint} />
        {isFileBased && (
          <IdentificationSection target={values.database} values={values} setValue={setValue} />
        )}
        {isCassandra(engine) && (
          <Section icon="server" title="Cluster">
            <ClusterFields values={values} setValue={setValue} />
          </Section>
        )}
      </div>
    </>
  );
}
