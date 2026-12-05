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
import * as connectionService from "@/services/connectionService";
import { getErrorMessage } from "@/services/tauri";
import { useConnectionStore } from "@/stores/connectionStore";
import { useNavigationStore } from "@/stores/navigationStore";

import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { CONNECTION_COLORS } from "@/utils/constants";
import { getEngineInfo } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";
import { Icon } from "@/components/particles/Icon";
import { DatabaseIcon } from "@/components/particles/DatabaseIcon";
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
  icon: "server" | "key" | "pencil";
  title: string;
  children: ReactNode;
};

function Section({ icon, title, children }: SectionProps) {
  return (
    <section className="flex flex-col gap-3.5 rounded-lg border border-line bg-card p-4">
      <h2 className="flex items-center gap-2 text-3xs font-semibold tracking-caps text-muted uppercase">
        <Icon name={icon} />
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
  const database = values.database.length > 0 ? `/${values.database}` : "";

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
  const passwordPlaceholder = hasStoredPassword ? "•••••••• (salva)" : "••••••••";
  const hasStoredSshSecret = isSaved && values.shouldSavePassword;
  const eyebrow = editing ? "Editar conexão" : "Passo 2 de 2";
  const connectionString = buildConnectionString(engine, values);

  function goBack() {
    goTo({ name: "connections" });
  }

  async function handleTest() {
    setBusyAction("test");

    try {
      const version = await connectionService.testConnection(toParams(), savedConnectionId);
      notifications.success("Conexão bem-sucedida", version.split(" on ")[0], { icon: "plug" });
    } catch (caught) {
      notifications.error("Falha na conexão", getErrorMessage(caught));
    } finally {
      setBusyAction(null);
    }
  }

  async function persist(): Promise<boolean> {
    const hasName = values.name.trim().length > 0;

    if (!hasName) {
      notifications.warning("Nome obrigatório", "Dê um nome à conexão para salvar.");
      document.getElementById("connection-name")?.focus();
      return false;
    }

    try {
      await saveConnection(toSavedConnection(), values.password || null, values.sshSecret || null);
      setIsSaved(true);
      return true;
    } catch (caught) {
      notifications.error("Não foi possível salvar", getErrorMessage(caught));
      return false;
    }
  }

  async function handleSave() {
    setBusyAction("save");

    const wasSaved = await persist();

    if (wasSaved) {
      notifications.success("Salvo", `Conexão “${values.name.trim()}” guardada.`);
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
        "Conectado",
        `${connection.name} · ${connection.host}:${connection.port}`,
        { icon: "plug" },
      );
    } catch (caught) {
      notifications.error("Falha na conexão", getErrorMessage(caught));
      setBusyAction(null);
    }
  }

  async function handleDelete() {
    try {
      await removeConnection(id);
      goBack();
    } catch (caught) {
      notifications.error("Não foi possível excluir", getErrorMessage(caught));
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
          Excluir
        </Button>
      )}
      <span className="flex min-w-0 flex-1 items-center gap-2 text-xs text-muted">
        <Icon name="lock" />
        <span className="truncate">
          A senha vai para o cofre do sistema operacional, não para o arquivo de configuração.
        </span>
      </span>
      <Button onClick={goBack}>Cancelar</Button>
      <Button
        isLoading={busyAction === "save"}
        disabled={!canSubmit}
        onClick={() => void handleSave()}
      >
        Salvar sem conectar
      </Button>
      <Button
        isLoading={busyAction === "connect"}
        disabled={!canSubmit}
        onClick={() => void handleConnect(false)}
      >
        Conectar
      </Button>
      <Button
        variant="primary"
        size="lg"
        isLoading={busyAction === "saveAndConnect"}
        disabled={!canSubmit}
        onClick={() => void handleConnect(true)}
      >
        Conectar e salvar
        <Icon name="arrow" />
      </Button>
    </>
  );

  return (
    <>
      <Dialog
        eyebrow={eyebrow}
        title="Configurar a conexão"
        description="As credenciais ficam no cofre do sistema. Nada é enviado para a nuvem."
        width="lg"
        onClose={goBack}
        footer={footer}
      >
        <form
          className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.95fr)] items-start gap-5 p-6 max-lg:grid-cols-1"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          <div className="flex min-w-0 flex-col gap-4">
            <Section icon="server" title="Servidor">
              <FormField label="Nome da conexão" htmlFor="connection-name">
                <Input
                  id="connection-name"
                  autoComplete="off"
                  placeholder="Ex.: Produção"
                  value={values.name}
                  onChange={(event) => setValue("name", event.target.value)}
                />
              </FormField>
              {isFileBased ? (
                <FormField label="Caminho do arquivo SQLite" htmlFor="database">
                  <Input
                    id="database"
                    isMono
                    autoComplete="off"
                    placeholder="C:\dados\meu-banco.sqlite"
                    value={values.database}
                    onChange={(event) => setValue("database", event.target.value)}
                  />
                </FormField>
              ) : (
                <>
                  <div className="grid grid-cols-[minmax(0,1fr)_96px] gap-3">
                    <FormField label="Host" htmlFor="host">
                      <Input
                        id="host"
                        isMono
                        autoComplete="off"
                        value={values.host}
                        onChange={(event) => setValue("host", event.target.value)}
                      />
                    </FormField>
                    <FormField label="Porta" htmlFor="port">
                      <Input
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
                  <FormField label="Banco" htmlFor="database">
                    <Input
                      id="database"
                      isMono
                      autoComplete="off"
                      placeholder="nome_do_banco"
                      value={values.database}
                      onChange={(event) => setValue("database", event.target.value)}
                    />
                  </FormField>
                </>
              )}
            </Section>

            {!isFileBased && (
              <Section icon="key" title="Credenciais">
                <FormField label="Usuário" htmlFor="user">
                  <Input
                    id="user"
                    isMono
                    autoComplete="off"
                    placeholder={engineInfo.userPlaceholder}
                    value={values.user}
                    onChange={(event) => setValue("user", event.target.value)}
                  />
                </FormField>
                <FormField label="Senha" htmlFor="password">
                  <div className="flex items-center rounded-[7px] border border-line-strong bg-field focus-within:border-accent-strong">
                    <input
                      id="password"
                      type={isPasswordVisible ? "text" : "password"}
                      autoComplete="off"
                      placeholder={passwordPlaceholder}
                      value={values.password}
                      onChange={(event) => setValue("password", event.target.value)}
                      className="h-9 min-w-0 flex-1 border-0 bg-transparent pl-3 font-mono text-[13px] text-fg outline-none"
                    />
                    <IconButton
                      icon={isPasswordVisible ? "eyeOff" : "eye"}
                      label="Mostrar ou ocultar senha"
                      tone="muted"
                      onClick={() => setIsPasswordVisible(!isPasswordVisible)}
                    />
                  </div>
                </FormField>
              </Section>
            )}

            <Section icon="pencil" title="Preferências">
              <div className="flex flex-col gap-1.5">
                <span className="text-3xs font-semibold tracking-caps text-muted uppercase">
                  Cor de identificação
                </span>
                <ColorPicker
                  label="Cor de identificação"
                  colors={CONNECTION_COLORS}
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
                  <span>Salvar senha neste computador</span>
                  <span className="text-xs text-muted">
                    Guardada no cofre de credenciais do sistema.
                  </span>
                </span>
              </Checkbox>
              <Checkbox
                isChecked={values.isReadOnly}
                onChange={(isChecked) => setValue("isReadOnly", isChecked)}
              >
                <span className="flex flex-col gap-0.5">
                  <span>Modo somente leitura</span>
                  <span className="text-xs text-muted">Bloqueia comandos que alteram dados.</span>
                </span>
              </Checkbox>
            </Section>
          </div>

          <div className="flex min-w-0 flex-col gap-4">
            <section className="flex flex-col gap-3.5 rounded-lg border border-line bg-card p-4">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-lg border border-line-strong bg-field">
                  <DatabaseIcon engine={engine} size={22} />
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="text-[13px] font-semibold">{engineInfo.name}</span>
                  <span className="text-2xs text-muted">{engineInfo.driver}</span>
                </div>
                <button
                  type="button"
                  onClick={() => goTo({ name: "connectionType" })}
                  className="border-0 bg-transparent text-xs font-semibold text-accent-strong"
                >
                  trocar
                </button>
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-3xs font-semibold tracking-caps text-muted uppercase">
                  String de conexão
                </span>
                <code className="rounded-lg border border-line bg-editor px-3 py-2.5 font-mono text-xs leading-normal break-all text-fg-soft">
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
                Testar conexão
              </Button>
            </section>

            {!isFileBased && (
              <>
                <h2 className="flex items-center gap-2 text-3xs font-semibold tracking-caps text-muted uppercase">
                  <Icon name="lock" />
                  Segurança e rede
                </h2>
                <ToggleCard
                  id="ssl-title"
                  icon="lock"
                  title="TLS / SSL"
                  description="Criptografa o tráfego entre o app e o servidor."
                  isOn={values.isSslEnabled}
                  onToggle={() => setValue("isSslEnabled", !values.isSslEnabled)}
                >
                  <Checkbox
                    isChecked={values.shouldRejectUnauthorized}
                    onChange={(isChecked) => setValue("shouldRejectUnauthorized", isChecked)}
                  >
                    Rejeitar certificados não autorizados
                  </Checkbox>
                </ToggleCard>
                <ToggleCard
                  id="ssh-title"
                  icon="tunnel"
                  title="Túnel SSH"
                  description="Conecta através de um bastião."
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
          title="Excluir conexão?"
          onClose={() => setIsDeleteOpen(false)}
          actions={
            <>
              <Button onClick={() => setIsDeleteOpen(false)}>Cancelar</Button>
              <Button variant="danger" onClick={handleDelete}>
                Excluir
              </Button>
            </>
          }
        >
          <p className="leading-normal text-muted">
            “{values.name || values.host}” e a senha guardada no sistema serão removidas. O banco em
            si não é afetado.
          </p>
        </Modal>
      )}
    </>
  );
}
