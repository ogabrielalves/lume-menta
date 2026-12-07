import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Icon } from "@/components/particles/Icon";
import * as fileService from "@/services/fileService";
import { FormField } from "@/components/molecules/FormField";
import { SegmentedControl } from "@/components/molecules/SegmentedControl";
import type { SshAuthMethod } from "@/types/generated/SshAuthMethod";
import type { ConnectionFormValues } from "./useConnectionForm";

import { useTranslation } from "@/hooks/useTranslation";
type SshFieldsProps = {
  values: ConnectionFormValues;
  setValue: <Key extends keyof ConnectionFormValues>(
    key: Key,
    value: ConnectionFormValues[Key],
  ) => void;
  hasStoredSecret: boolean;
};

export function SshFields({ values, setValue, hasStoredSecret }: SshFieldsProps) {
  const { t } = useTranslation();
  const isKeyAuth = values.sshAuthMethod === "privateKey";
  const secretLabel = isKeyAuth ? t("ssh.keyPassword") : t("ssh.password");
  const secretPlaceholder = hasStoredSecret ? t("connectionForm.passwordSaved") : "••••••••";
  const authOptions = [
    { value: "password", label: t("connectionForm.password") },
    { value: "privateKey", label: t("ssh.privateKey") },
  ];

  async function handlePickKey() {
    const path = await fileService.pickFile(t("ssh.pickKey")).catch(() => null);

    if (path) setValue("sshPrivateKeyPath", path);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4">
        <div className="min-w-56 flex-[1_1_16rem]">
          <FormField label={t("ssh.host")} htmlFor="ssh-host">
            <Input
              variant="form"
              id="ssh-host"
              isMono
              autoComplete="off"
              placeholder={t("ssh.hostPlaceholder")}
              value={values.sshHost}
              onChange={(event) => setValue("sshHost", event.target.value)}
            />
          </FormField>
        </div>
        <div className="w-[110px]">
          <FormField label={t("connectionForm.port")} htmlFor="ssh-port">
            <Input
              variant="form"
              id="ssh-port"
              isMono
              inputMode="numeric"
              value={values.sshPort}
              onChange={(event) => setValue("sshPort", event.target.value.replace(/\D/g, ""))}
            />
          </FormField>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-4">
        <div className="min-w-56 flex-[1_1_16rem]">
          <FormField label={t("ssh.user")} htmlFor="ssh-user">
            <Input
              variant="form"
              id="ssh-user"
              autoComplete="off"
              placeholder="ubuntu"
              value={values.sshUser}
              onChange={(event) => setValue("sshUser", event.target.value)}
            />
          </FormField>
        </div>
        <SegmentedControl
          label={t("ssh.authMethod")}
          options={authOptions}
          value={values.sshAuthMethod}
          onChange={(value) => setValue("sshAuthMethod", value as SshAuthMethod)}
        />
      </div>

      {isKeyAuth && (
        <FormField label={t("ssh.keyPath")} htmlFor="ssh-key-path">
          <div className="flex gap-2">
            <Input
              variant="form"
              id="ssh-key-path"
              isMono
              autoComplete="off"
              placeholder={t("ssh.keyPathPlaceholder")}
              value={values.sshPrivateKeyPath}
              onChange={(event) => setValue("sshPrivateKeyPath", event.target.value)}
            />
            <Button onClick={() => void handlePickKey()}>
              <Icon name="download" />
              {t("ssh.select")}
            </Button>
          </div>
        </FormField>
      )}

      <FormField label={secretLabel} htmlFor="ssh-secret" isOptional={isKeyAuth}>
        <Input
          variant="form"
          id="ssh-secret"
          type="password"
          autoComplete="off"
          placeholder={secretPlaceholder}
          value={values.sshSecret}
          onChange={(event) => setValue("sshSecret", event.target.value)}
        />
      </FormField>
    </div>
  );
}
