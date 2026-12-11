import { useState } from "react";
import type { ReactNode } from "react";
import { Button } from "@/components/atoms/Button";
import { Checkbox } from "@/components/atoms/Checkbox";
import { IconButton } from "@/components/atoms/IconButton";
import { Input } from "@/components/atoms/Input";
import { ColorPicker } from "@/components/molecules/ColorPicker";
import { FormField } from "@/components/molecules/FormField";
import { Modal } from "@/components/organisms/Modal";
import { Dialog } from "@/components/organisms/Dialog";
import { useNotifications } from "@/hooks/useNotifications";
import { useSessionStarter } from "@/hooks/useSessionStarter";
import { useTranslation } from "@/hooks/useTranslation";
import * as connectionService from "@/services/connectionService";
import { getErrorMessage } from "@/services/tauri";
import { useConnectionStore } from "@/stores/connectionStore";
import { useNavigationStore } from "@/stores/navigationStore";

import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { CONNECTION_COLORS } from "@/utils/constants";
import { getEngineInfo } from "@/utils/engines";
import { isCassandra, isMysql } from "@/utils/sql";
import type { DatabaseEngine } from "@/utils/engines";
import { Icon } from "@/components/particles/Icon";
import { DatabaseIcon } from "@/components/particles/DatabaseIcon";
import { CertificateFields } from "./CertificateFields";
import { ClusterFields } from "./ClusterFields";
import { SshFields } from "./SshFields";
import { TagPicker } from "./TagPicker";
import { ToggleCard } from "./ToggleCard";
import { useConnectionForm } from "./useConnectionForm";
import type { ConnectionFormValues } from "./useConnectionForm";

type ConnectionFormPageProps = {
  engine: DatabaseEngine;
  editing: SavedConnection | null;
  prefill: Partial<ConnectionParams> | null;
};

type BusyAction = "test" | "connect" | "saveAndConnect" | "save" | null;

type SectionProps = {
  icon: "server" | "key" | "pencil" | "plug";
  title: string;
  children: ReactNode;
};

function Section({ icon, title, children }: SectionProps) {
  return (
    <section className="flex flex-col gap-4 rounded-[22px] border border-line bg-card px-[22px] py-5 shadow-card">
      <h2 className="flex items-center gap-2.5 font-mono text-2xs font-medium tracking-caps text-dim uppercase">
        <span className="flex text-muted">
          <Icon name={icon} />
        </span>
        {title}
        <span className="h-px flex-1 bg-line" />
      </h2>
      {children}
    </section>
  );
}

function buildConnectionString(engine: string, values: ConnectionFormValues): string {
  const hasUser = values.user.length > 0;
  const credentials = hasUser ? `${values.user}:•••@` : "";
  const hasDatabase = values.database.length > 0 && !values.shouldShowAllDatabases;
  const database = hasDatabase ? `/${values.database}` : "";

  return `${engine}://${credentials}${values.host}:${values.port}${database}`;
}

export function ConnectionFormPage({ engine, editing, prefill }: ConnectionFormPageProps) {
  const { id, values, setValue, toParams, toSavedConnection } = useConnectionForm(
    engine,
    editing,
    prefill,
  );
  const engineInfo = getEngineInfo(engine);
  const isFileBased = engineInfo.isFileBased;
  const goTo = useNavigationStore((state) => state.goTo);
  const notifications = useNotifications();
  const { t } = useTranslation();
  const { saveConnection, removeConnection } = useConnectionStore();
  const startSession = useSessionStarter();
  const [isSaved, setIsSaved] = useState(editing !== null);
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);

  const hasHost = values.host.trim().length > 0;
  const hasDatabaseFile = values.database.trim().length > 0;
  const hasTarget = isFileBased ? hasDatabaseFile : hasHost;
  const isBusy = busyAction !== null;
  const canSubmit = hasTarget && !isBusy;
  const savedConnectionId = isSaved ? id : null;
  const hasStoredPassword = isSaved && values.shouldSavePassword;
  const passwordPlaceholder = hasStoredPassword ? t("connectionForm.passwordSaved") : "••••••••";
  const hasStoredSshSecret = isSaved && values.shouldSavePassword;
  const eyebrow = editing ? t("connectionForm.editEyebrow") : t("connectionForm.step");
  const connectionString = buildConnectionString(engine, values);
  const databaseLabel = isCassandra(engine) ? "Keyspace" : t("connectionForm.database");

  function goBack() {
    goTo({ name: "connections" });
  }

  async function handleTest() {
    setBusyAction("test");

    try {
      const version = await connectionService.testConnection(toParams(), savedConnectionId);
      notifications.success(t("connectionForm.testSucceeded"), version.split(" on ")[0], {
        icon: "plug",
      });
    } catch (caught) {
      notifications.error(t("connections.connectionFailed"), getErrorMessage(caught));
    } finally {
      setBusyAction(null);
    }
  }

  async function persist(): Promise<boolean> {
    const hasName = values.name.trim().length > 0;

    if (!hasName) {
      notifications.warning(t("connectionForm.nameRequired"), t("connectionForm.nameRequiredHint"));
      document.getElementById("connection-name")?.focus();
      return false;
    }

    try {
      await saveConnection(toSavedConnection(), values.password || null, values.sshSecret || null);
      setIsSaved(true);
      return true;
    } catch (caught) {
      notifications.error(t("connectionForm.saveFailed"), getErrorMessage(caught));
      return false;
    }
  }

  async function handleSave() {
    setBusyAction("save");

    const wasSaved = await persist();

    if (wasSaved) {
      notifications.success(
        t("connectionForm.saved"),
        t("connectionForm.savedMessage", { name: values.name.trim() }),
      );
    }

    setBusyAction(null);
  }

  async function handleConnect(shouldSave: boolean) {
    setBusyAction(shouldSave ? "saveAndConnect" : "connect");

    if (shouldSave) {
      const wasSaved = await persist();

      if (!wasSaved) {
        setBusyAction(null);
        return;
      }
    }

    try {
      const sessionId = await connectionService.openConnection(
        toParams(),
        shouldSave || isSaved ? id : null,
      );
      const connection = toSavedConnection();
      startSession(sessionId, connection);
      notifications.success(
        t("connections.connected"),
        `${connection.name} · ${connection.host}:${connection.port}`,
        { icon: "plug" },
      );
    } catch (caught) {
      notifications.error(t("connections.connectionFailed"), getErrorMessage(caught));
      setBusyAction(null);
    }
  }

  async function handleDelete() {
    try {
      await removeConnection(id);
      goBack();
    } catch (caught) {
      notifications.error(t("connectionForm.deleteFailed"), getErrorMessage(caught));
    }
  }

  function handleSubmit() {
    if (canSubmit) void handleConnect(true);
  }

  const footer = (
    <>
      {isSaved && (
        <Button variant="dangerOutline" onClick={() => setIsDeleteOpen(true)}>
          <Icon name="trash" />
          {t("connectionForm.delete")}
        </Button>
      )}
      <span className="flex min-w-0 flex-[1_1_320px] items-center gap-2.5 text-[13px] text-dim">
        <Icon name="lock" />
        <span>{t("connectionForm.passwordVaultNote")}</span>
      </span>
      <Button onClick={goBack}>{t("common.cancel")}</Button>
      <Button
        isLoading={busyAction === "save"}
        disabled={!canSubmit}
        onClick={() => void handleSave()}
      >
        {t("connectionForm.saveWithoutConnecting")}
      </Button>
      <Button
        isLoading={busyAction === "connect"}
        disabled={!canSubmit}
        onClick={() => void handleConnect(false)}
      >
        {t("connectionForm.connect")}
      </Button>
      <Button
        variant="primary"
        isLoading={busyAction === "saveAndConnect"}
        disabled={!canSubmit}
        onClick={() => void handleConnect(true)}
      >
        <Icon name="plug" />
        {t("connectionForm.connectAndSave")}
      </Button>
    </>
  );

  return (
    <>
      <Dialog
        eyebrow={eyebrow}
        title={t("connectionForm.title")}
        description={t("connectionForm.description")}
        step={editing ? null : { current: 2, total: 2 }}
        onClose={goBack}
        footer={footer}
      >
        <form
          className="grid grid-cols-2 items-start gap-5 px-[30px] py-6 max-lg:grid-cols-1"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          <div className="flex min-w-0 flex-col gap-4">
            <Section icon="server" title={t("connectionForm.server")}>
              <FormField label={t("connectionForm.name")} htmlFor="connection-name">
                <Input
                  variant="form"
                  id="connection-name"
                  autoComplete="off"
                  placeholder={t("connectionForm.namePlaceholder")}
                  value={values.name}
                  onChange={(event) => setValue("name", event.target.value)}
                />
              </FormField>
              {isFileBased ? (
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
                        onChange={(event) =>
                          setValue("port", event.target.value.replace(/\D/g, ""))
                        }
                      />
                    </FormField>
                  </div>
                  <FormField label={databaseLabel} htmlFor="database">
                    <Input
                      variant="form"
                      id="database"
                      isMono
                      autoComplete="off"
                      placeholder={t("connectionForm.databasePlaceholder")}
                      disabled={values.shouldShowAllDatabases}
                      value={values.shouldShowAllDatabases ? "" : values.database}
                      onChange={(event) => setValue("database", event.target.value)}
                    />
                  </FormField>
                  {isMysql(engine) && (
                    <Checkbox
                      isChecked={values.shouldShowAllDatabases}
                      onChange={(isChecked) => setValue("shouldShowAllDatabases", isChecked)}
                    >
                      {t("connectionForm.showAllDatabases")}
                    </Checkbox>
                  )}
                </>
              )}
            </Section>

            {!isFileBased && (
              <Section icon="key" title={t("connectionForm.credentials")}>
                <FormField label={t("connectionForm.user")} htmlFor="user">
                  <Input
                    variant="form"
                    id="user"
                    isMono
                    autoComplete="off"
                    placeholder={engineInfo.userPlaceholder}
                    value={values.user}
                    onChange={(event) => setValue("user", event.target.value)}
                  />
                </FormField>
                <FormField label={t("connectionForm.password")} htmlFor="password">
                  <div className="flex h-11 items-center rounded-2xl border border-line-strong bg-chip pr-1 focus-within:border-accent-strong">
                    <input
                      id="password"
                      type={isPasswordVisible ? "text" : "password"}
                      autoComplete="off"
                      placeholder={passwordPlaceholder}
                      value={values.password}
                      onChange={(event) => setValue("password", event.target.value)}
                      className="h-full min-w-0 flex-1 border-0 bg-transparent pl-3.5 font-mono text-[13.5px] text-fg outline-none"
                    />
                    <IconButton
                      icon={isPasswordVisible ? "eyeOff" : "eye"}
                      label={t("connectionForm.togglePassword")}
                      tone="muted"
                      onClick={() => setIsPasswordVisible(!isPasswordVisible)}
                    />
                  </div>
                </FormField>
              </Section>
            )}

            {isCassandra(engine) && (
              <Section icon="server" title="Cluster">
                <ClusterFields values={values} setValue={setValue} />
              </Section>
            )}

            <Section icon="pencil" title={t("connectionForm.preferences")}>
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
              <Checkbox
                isChecked={values.shouldSavePassword}
                onChange={(isChecked) => setValue("shouldSavePassword", isChecked)}
              >
                <span className="flex flex-col gap-0.5">
                  <span>{t("connectionForm.savePassword")}</span>
                  <span className="text-xs text-muted">{t("connectionForm.savePasswordHint")}</span>
                </span>
              </Checkbox>
              <Checkbox
                isChecked={values.isReadOnly}
                onChange={(isChecked) => setValue("isReadOnly", isChecked)}
              >
                <span className="flex flex-col gap-0.5">
                  <span>{t("connectionForm.readOnly")}</span>
                  <span className="text-xs text-muted">{t("connectionForm.readOnlyHint")}</span>
                </span>
              </Checkbox>
            </Section>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <Section icon="plug" title={t("connectionForm.connection")}>
              <div className="flex items-center gap-3">
                <span className="flex w-8 shrink-0 justify-center">
                  <DatabaseIcon engine={engine} size={28} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[15px] font-semibold">{engineInfo.name}</span>
                  <span className="font-mono text-xs text-dim">{engineInfo.driver}</span>
                </div>
                <button
                  type="button"
                  onClick={() => goTo({ name: "connectionType" })}
                  className="border-0 bg-transparent text-[13px] font-semibold text-accent-strong hover:underline"
                >
                  {t("connectionForm.change")}
                </button>
              </div>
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
              <Button
                size="lg"
                isFullWidth
                isLoading={busyAction === "test"}
                disabled={!canSubmit}
                onClick={handleTest}
              >
                <Icon name="bolt" />
                {t("connectionForm.test")}
              </Button>
            </Section>

            {!isFileBased && (
              <>
                <h2 className="-mb-1 flex items-center gap-2.5 font-mono text-2xs font-medium tracking-caps text-dim uppercase">
                  <span className="flex text-muted">
                    <Icon name="shield" />
                  </span>
                  {t("connectionForm.security")}
                </h2>
                <ToggleCard
                  id="ssl-title"
                  icon="lock"
                  title="TLS / SSL"
                  description={t("connectionForm.sslDescription")}
                  isOn={values.isSslEnabled}
                  onToggle={() => setValue("isSslEnabled", !values.isSslEnabled)}
                >
                  <Checkbox
                    isChecked={values.shouldRejectUnauthorized}
                    onChange={(isChecked) => setValue("shouldRejectUnauthorized", isChecked)}
                  >
                    {t("connectionForm.rejectUnauthorized")}
                  </Checkbox>
                  {isCassandra(engine) && <CertificateFields values={values} setValue={setValue} />}
                </ToggleCard>
                <ToggleCard
                  id="ssh-title"
                  icon="tunnel"
                  title={t("connectionForm.sshTunnel")}
                  description={t("connectionForm.sshDescription")}
                  isOn={values.isSshEnabled}
                  onToggle={() => setValue("isSshEnabled", !values.isSshEnabled)}
                >
                  <SshFields
                    values={values}
                    setValue={setValue}
                    hasStoredSecret={hasStoredSshSecret}
                  />
                </ToggleCard>
              </>
            )}
          </div>
          <button type="submit" hidden />
        </form>
      </Dialog>

      {isDeleteOpen && (
        <Modal
          title={t("connectionForm.deleteTitle")}
          onClose={() => setIsDeleteOpen(false)}
          actions={
            <>
              <Button onClick={() => setIsDeleteOpen(false)}>{t("common.cancel")}</Button>
              <Button variant="danger" onClick={handleDelete}>
                {t("connectionForm.delete")}
              </Button>
            </>
          }
        >
          <p className="leading-normal text-muted">
            {t("connectionForm.deleteMessage", { name: values.name || values.host })}
          </p>
        </Modal>
      )}
    </>
  );
}
