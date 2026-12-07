import { useState } from "react";
import { Button } from "@/components/atoms/Button";
import { ErrorMessage } from "@/components/atoms/ErrorMessage";
import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { Modal } from "@/components/organisms/Modal";
import { useTranslation } from "@/hooks/useTranslation";
import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import { parseConnectionUrl } from "@/utils/connectionUrl";

type ImportUrlModalProps = {
  onClose: () => void;
  onImport: (params: Partial<ConnectionParams>) => void;
};

export function ImportUrlModal({ onClose, onImport }: ImportUrlModalProps) {
  const { t } = useTranslation();
  const [url, setUrl] = useState("");
  const [error, setError] = useState<string | null>(null);

  const hasUrl = url.trim().length > 0;

  function handleSubmit() {
    try {
      onImport(parseConnectionUrl(url, t));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("importUrl.invalid"));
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
      title={t("importUrl.title")}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" disabled={!hasUrl} onClick={handleSubmit}>
            {t("common.continue")}
          </Button>
        </>
      }
    >
      <FormField label={t("importUrl.label")} htmlFor="connection-url">
        <Input
          id="connection-url"
          isMono
          autoComplete="off"
          placeholder={t("importUrl.placeholder")}
          value={url}
          onChange={(event) => handleChange(event.target.value)}
          onKeyDown={(event) => handleKeyDown(event.key)}
        />
      </FormField>
      {error && <ErrorMessage message={error} />}
    </Modal>
  );
}
