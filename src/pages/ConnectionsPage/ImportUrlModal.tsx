import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { Modal } from "@/components/organisms/Modal";
import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import { parseConnectionUrl } from "@/utils/connectionUrl";

type ImportUrlModalProps = {
  onClose: () => void;
  onImport: (params: Partial<ConnectionParams>) => void;
};

export function ImportUrlModal({ onClose, onImport }: ImportUrlModalProps) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const hasUrl = url.trim().length > 0;

  function handleSubmit() {
    try {
      onImport(parseConnectionUrl(url));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "URL inválida.");
    }
  }

  function handleChange(value: string) {
    setUrl(value);
    setError(null);
  }

  function handleKeyDown(key: string) {
    const shouldSubmit = key === "Enter" && hasUrl;

    if (shouldSubmit) handleSubmit();
  }

  return (
    <Modal
      title="Importar de URL"
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Cancelar</Button>
          <Button variant="primary" disabled={!hasUrl} onClick={handleSubmit}>
            Continuar
          </Button>
        </>
      }
    >
      <FormField label="String de conexão" htmlFor="connection-url">
        <Input
          id="connection-url"
          isMono
          autoComplete="off"
          placeholder="postgres:// ou mysql://usuario:senha@host/banco"
          value={url}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={(event) => handleKeyDown(event.key)}
        />
      </FormField>
      {error && <ErrorMessage message={error} />}
    </Modal>
  );
}
