import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { Icon } from "@/components/particles/Icon";
import { useTranslation } from "@/hooks/useTranslation";
import type { MessageKey } from "@/locales";
import * as fileService from "@/services/fileService";
import type { ConnectionFormValues } from "./useConnectionForm";

type CertificatePath = "caCertificatePath" | "clientCertificatePath" | "clientKeyPath";

type CertificateFieldsProps = {
  values: ConnectionFormValues;
  setValue: <Key extends keyof ConnectionFormValues>(
    key: Key,
    value: ConnectionFormValues[Key],
  ) => void;
};

const CERTIFICATE_FIELDS: { key: CertificatePath; label: MessageKey }[] = [
  { key: "caCertificatePath", label: "certificate.authority" },
  { key: "clientCertificatePath", label: "certificate.client" },
  { key: "clientKeyPath", label: "certificate.key" },
];

export function CertificateFields({ values, setValue }: CertificateFieldsProps) {
  const { t } = useTranslation();

  async function handlePick(key: CertificatePath) {
    const path = await fileService.pickFile(t("certificate.pick")).catch(() => null);

    if (path) setValue(key, path);
  }

  return (
    <div className="flex flex-col gap-4">
      {CERTIFICATE_FIELDS.map((field) => (
        <FormField key={field.key} label={t(field.label)} htmlFor={field.key} isOptional>
          <div className="flex gap-2">
            <Input
              variant="form"
              id={field.key}
              isMono
              autoComplete="off"
              placeholder={t("certificate.placeholder")}
              value={values[field.key]}
              onChange={(event) => setValue(field.key, event.target.value)}
            />
            <Button onClick={() => void handlePick(field.key)}>
              <Icon name="download" />
              {t("ssh.select")}
            </Button>
          </div>
        </FormField>
      ))}
    </div>
  );
}
