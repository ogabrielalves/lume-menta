import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Dialog } from "@/components/organisms/Dialog";
import { Modal } from "@/components/organisms/Modal";
import { DatabaseIcon } from "@/components/particles/DatabaseIcon";
import { Icon } from "@/components/particles/Icon";
import { useNotifications } from "@/hooks/useNotifications";
import { useSessionStarter } from "@/hooks/useSessionStarter";
import { useTranslation } from "@/hooks/useTranslation";
import * as connectionService from "@/services/connectionService";
import { getErrorMessage } from "@/services/tauri";
import { useConnectionStore } from "@/stores/connectionStore";
import { useNavigationStore } from "@/stores/navigationStore";
import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { getEngineInfo } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";
import { CredentialsStep } from "./CredentialsStep";
import { ReviewStep } from "./ReviewStep";
import { SecurityStep } from "./SecurityStep";
import { ServerStep } from "./ServerStep";
import { StepNav } from "./StepNav";
import { getSteps } from "./steps";
import type { StepId } from "./steps";
import { useConnectionForm } from "./useConnectionForm";

type ConnectionFormPageProps = {
  engine: DatabaseEngine;
  editing: SavedConnection | null;
  prefill: Partial<ConnectionParams> | null;
};

type BusyAction = "test" | "connect" | "saveAndConnect" | "save" | null;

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
  const [stepId, setStepId] = useState<StepId>(editing ? "review" : "server");

  const hasHost = values.host.trim().length > 0;
  const hasDatabaseFile = values.database.trim().length > 0;
  const hasTarget = isFileBased ? hasDatabaseFile : hasHost;
  const isBusy = busyAction !== null;
  const canSubmit = hasTarget && !isBusy;
  const savedConnectionId = isSaved ? id : null;
  const hasStoredPassword = isSaved && values.shouldSavePassword;
  const steps = getSteps(isFileBased);
  const stepIndex = steps.findIndex((item) => item.id === stepId);
  const step = steps[stepIndex];
  const previousStep = steps[stepIndex - 1];
  const nextStep = steps[stepIndex + 1];
  const isReview = step.id === "review";
  const eyebrow = t("connectionForm.stepCount", {
    current: stepIndex + 1,
    total: steps.length,
  });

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
      setStepId("server");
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

  function handleContinue() {
    if (nextStep && hasTarget) setStepId(nextStep.id);
  }

  function handleSubmit() {
    if (!isReview) {
      handleContinue();
      return;
    }

    if (canSubmit) void handleConnect(true);
  }

  const aside = (
    <>
      <div className="mb-[30px]">
        <span className="font-mono text-2xs font-medium tracking-caps text-dim uppercase">
          {editing ? t("connectionForm.editEyebrow") : t("connections.new")}
        </span>
        <div className="mt-3 flex items-center gap-2.5">
          <span className="flex w-[30px] shrink-0 justify-center">
            <DatabaseIcon engine={engine} size={26} />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px] font-semibold">{engineInfo.name}</span>
            <span className="font-mono text-xs text-dim">{engineInfo.driver}</span>
          </div>
          <button
            type="button"
            onClick={() => goTo({ name: "connectionType" })}
            className="border-0 bg-transparent p-0 text-[13px] font-semibold text-accent-strong hover:underline"
          >
            {t("connectionForm.change")}
          </button>
        </div>
      </div>
      <StepNav steps={steps} currentId={step.id} onSelect={setStepId} />
    </>
  );

  const footer = (
    <>
      <span className="flex min-w-0 flex-1 items-center gap-2.5 text-[13px] text-dim">
        {previousStep ? (
          <Button variant="ghost" onClick={() => setStepId(previousStep.id)}>
            <Icon name="back" />
            {t("connectionForm.back")}
          </Button>
        ) : (
          <>
            <Icon name="lock" />
            <span>{t("connectionForm.passwordVaultNote")}</span>
          </>
        )}
      </span>
      {isSaved && (
        <Button variant="dangerOutline" onClick={() => setIsDeleteOpen(true)}>
          <Icon name="trash" />
          {t("connectionForm.delete")}
        </Button>
      )}
      <Button onClick={goBack}>{t("common.cancel")}</Button>
      {isReview ? (
        <>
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
            <Icon name="arrow" />
            {t("connectionForm.connectAndSave")}
          </Button>
        </>
      ) : (
        <Button variant="primary" disabled={!hasTarget} onClick={handleContinue}>
          <Icon name="arrow" />
          {t("common.continue")}
        </Button>
      )}
    </>
  );

  return (
    <>
      <Dialog
        eyebrow={eyebrow}
        title={t(step.title)}
        description={t(step.description)}
        aside={aside}
        onClose={goBack}
        footer={footer}
      >
        <form
          key={step.id}
          className="grid animate-fade-in grid-cols-2 items-start gap-5 px-[30px] py-6"
          onSubmit={(event) => {
            event.preventDefault();
            handleSubmit();
          }}
        >
          {step.id === "server" && (
            <ServerStep engine={engine} values={values} setValue={setValue} />
          )}
          {step.id === "credentials" && (
            <CredentialsStep
              engine={engine}
              values={values}
              setValue={setValue}
              hasStoredPassword={hasStoredPassword}
            />
          )}
          {step.id === "security" && (
            <SecurityStep
              engine={engine}
              values={values}
              setValue={setValue}
              hasStoredSecret={hasStoredPassword}
            />
          )}
          {isReview && (
            <ReviewStep
              engine={engine}
              values={values}
              hasStoredPassword={hasStoredPassword}
              isTesting={busyAction === "test"}
              canTest={canSubmit}
              onTest={() => void handleTest()}
              onEdit={setStepId}
            />
          )}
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
