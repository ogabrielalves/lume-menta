import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { Modal } from "@/components/organisms/Modal";
import { useTranslation } from "@/hooks/useTranslation";
import type { MessageKey } from "@/locales";
import type { PendingAction } from "./useTableActions";

type TableActionModalProps = {
  action: PendingAction;
  isActing: boolean;
  onConfirm: (newName: string) => void;
  onCancel: () => void;
};

const TITLES: Record<PendingAction["kind"], MessageKey> = {
  rename: "tableAction.renameTitle",
  truncate: "tableAction.truncateTitle",
  drop: "tableAction.dropTitle",
};

const CONFIRM_LABELS: Record<PendingAction["kind"], MessageKey> = {
  rename: "tableAction.rename",
  truncate: "tableAction.truncate",
  drop: "tableAction.drop",
};

export function TableActionModal({ action, isActing, onConfirm, onCancel }: TableActionModalProps) {
  const { t } = useTranslation();
  const [newName, setNewName] = useState(action.table);

  const isRename = action.kind === "rename";
  const isDestructive = !isRename;
  const hasNewName = newName.trim().length > 0;
  const canConfirm = isDestructive || hasNewName;
  const isTruncate = action.kind === "truncate";
  const consequence = isTruncate
    ? t("tableAction.truncateConsequence")
    : t("tableAction.dropConsequence");

  function handleKeyDown(key: string) {
    const shouldConfirm = key === "Enter" && canConfirm && !isActing;

    if (shouldConfirm) onConfirm(newName);
  }

  return (
    <Modal
      title={t(TITLES[action.kind])}
      onClose={onCancel}
      actions={
        <>
          <Button onClick={onCancel} disabled={isActing}>
            {t("common.cancel")}
          </Button>
          <Button
            variant={isRename ? "primary" : "danger"}
            isLoading={isActing}
            disabled={!canConfirm}
            onClick={() => onConfirm(newName)}
          >
            {t(CONFIRM_LABELS[action.kind])}
          </Button>
        </>
      }
    >
      {isRename ? (
        <FormField label={t("tableAction.newName")} htmlFor="new-table-name">
          <Input
            id="new-table-name"
            isMono
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            onKeyDown={(event) => handleKeyDown(event.key)}
          />
        </FormField>
      ) : (
        <p className="leading-normal text-muted">
          <strong className="font-mono text-fg">{action.table}</strong>. {consequence}{" "}
          {t("tableAction.irreversible")}
        </p>
      )}
    </Modal>
  );
}
