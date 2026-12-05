import { Button } from "@/components/atoms/Button";
import { Input } from "@/components/atoms/Input";
import { Icon } from "@/components/particles/Icon";
import * as fileService from "@/services/fileService";
import { FormField } from "@/components/molecules/FormField";
import { SegmentedControl } from "@/components/molecules/SegmentedControl";
import type { SshAuthMethod } from "@/types/generated/SshAuthMethod";
import type { ConnectionFormValues } from "./useConnectionForm";

type SshFieldsProps = {
  values: ConnectionFormValues;
  setValue: <Key extends keyof ConnectionFormValues>(
    key: Key,
    value: ConnectionFormValues[Key],
  ) => void;
  hasStoredSecret: boolean;
};

const AUTH_OPTIONS = [
  { value: "password", label: "Senha" },
  { value: "privateKey", label: "Chave privada" },
];

export function SshFields({ values, setValue, hasStoredSecret }: SshFieldsProps) {
  const isKeyAuth = values.sshAuthMethod === "privateKey";
  const secretLabel = isKeyAuth ? "Senha da chave" : "Senha do SSH";
  const secretPlaceholder = hasStoredSecret ? "•••••••• (salva)" : "••••••••";

  async function handlePickKey() {
    const path = await fileService.pickFile("Selecionar chave privada").catch(() => null);

    if (path) setValue("sshPrivateKeyPath", path);
  }

  return (
    <div className="flex flex-col gap-4 pt-2">
      <div className="flex flex-wrap gap-4">
        <div className="min-w-56 flex-[1_1_16rem]">
          <FormField label="Host SSH" htmlFor="ssh-host">
            <Input
              id="ssh-host"
              isMono
              autoComplete="off"
              placeholder="bastion.exemplo.com"
              value={values.sshHost}
              onChange={(event) => setValue("sshHost", event.target.value)}
            />
          </FormField>
        </div>
        <div className="w-32">
          <FormField label="Porta" htmlFor="ssh-port">
            <Input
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
          <FormField label="Usuário SSH" htmlFor="ssh-user">
            <Input
              id="ssh-user"
              autoComplete="off"
              placeholder="ubuntu"
              value={values.sshUser}
              onChange={(event) => setValue("sshUser", event.target.value)}
            />
          </FormField>
        </div>
        <SegmentedControl
          label="Método de autenticação SSH"
          options={AUTH_OPTIONS}
          value={values.sshAuthMethod}
          onChange={(value) => setValue("sshAuthMethod", value as SshAuthMethod)}
        />
      </div>

      {isKeyAuth && (
        <FormField label="Caminho da chave privada" htmlFor="ssh-key-path">
          <div className="flex gap-2">
            <Input
              id="ssh-key-path"
              isMono
              autoComplete="off"
              placeholder="C:\Users\voce\.ssh\id_ed25519"
              value={values.sshPrivateKeyPath}
              onChange={(event) => setValue("sshPrivateKeyPath", event.target.value)}
            />
            <Button onClick={() => void handlePickKey()}>
              <Icon name="download" />
              Selecionar
            </Button>
          </div>
        </FormField>
      )}

      <FormField label={secretLabel} htmlFor="ssh-secret" isOptional={isKeyAuth}>
        <Input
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
