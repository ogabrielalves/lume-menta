import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { Modal } from "@/components/organisms/Modal";
import type { PendingAction } from "./useTableActions";

type TableActionModalProps = {
  action: PendingAction;
  isActing: boolean;
  onConfirm: (newName: string) => void;
  onCancel: () => void;
};

const TITLES: Record<PendingAction["kind"], string> = {
  rename: "Renomear tabela",
  truncate: "Truncar tabela?",
  drop: "Excluir tabela?",
};

const CONFIRM_LABELS: Record<PendingAction["kind"], string> = {
  rename: "Renomear",
  truncate: "Truncar",
  drop: "Excluir",
};

export function TableActionModal({ action, isActing, onConfirm, onCancel }: TableActionModalProps) {
  const [newName, setNewName] = useState(action.table);

  const isRename = action.kind === "rename";
  const isDestructive = !isRename;
  const hasNewName = newName.trim().length > 0;
  const canConfirm = isDestructive || hasNewName;
  const consequence =
    action.kind === "truncate"
      ? "Todas as linhas serão apagadas."
      : "A tabela e todos os seus dados serão removidos.";

  function handleKeyDown(key: string) {
    const shouldConfirm = key === "Enter" && canConfirm && !isActing;

    if (shouldConfirm) onConfirm(newName);
  }

  return (
    <Modal
      title={TITLES[action.kind]}
      onClose={onCancel}
      actions={
        <>
          <Button onClick={onCancel} disabled={isActing}>
            Cancelar
          </Button>
          <Button
            variant={isRename ? "primary" : "danger"}
            isLoading={isActing}
            disabled={!canConfirm}
            onClick={() => onConfirm(newName)}
          >
            {CONFIRM_LABELS[action.kind]}
          </Button>
        </>
      }
    >
      {isRename ? (
        <FormField label="Novo nome" htmlFor="new-table-name">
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
          <strong className="font-mono text-fg">{action.table}</strong>. {consequence} Essa ação não
          pode ser desfeita.
        </p>
      )}
    </Modal>
  );
}
