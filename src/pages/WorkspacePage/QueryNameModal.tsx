import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { Modal } from "@/components/organisms/Modal";

type QueryNameModalProps = {
  title: string;
  confirmLabel: string;
  initialName: string;
  onConfirm: (name: string) => void;
  onCancel: () => void;
};

export function QueryNameModal({
  title,
  confirmLabel,
  initialName,
  onConfirm,
  onCancel,
}: QueryNameModalProps) {
  const [name, setName] = useState(initialName);

  const trimmedName = name.trim();
  const hasName = trimmedName.length > 0;

  function handleKeyDown(key: string) {
    const shouldConfirm = key === "Enter" && hasName;

    if (shouldConfirm) onConfirm(trimmedName);
  }

  return (
    <Modal
      title={title}
      onClose={onCancel}
      actions={
        <>
          <Button onClick={onCancel}>Cancelar</Button>
          <Button variant="primary" disabled={!hasName} onClick={() => onConfirm(trimmedName)}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <FormField label="Nome da consulta" htmlFor="query-name">
        <Input
          id="query-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => handleKeyDown(event.key)}
        />
      </FormField>
    </Modal>
  );
}
