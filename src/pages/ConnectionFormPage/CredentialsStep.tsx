import { Checkbox } from "@/components/atoms/Checkbox";
import { Input } from "@/components/atoms/Input";
import { FormField } from "@/components/molecules/FormField";
import { PasswordInput } from "@/components/molecules/PasswordInput";
import { useTranslation } from "@/hooks/useTranslation";
import { getEngineInfo } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";
import { IdentificationSection } from "./IdentificationSection";
import { InfoNote } from "./InfoNote";
import { ReadOnlyCheckbox } from "./ReadOnlyCheckbox";
import { Section } from "./Section";
import type { ConnectionFormValues, SetConnectionValue } from "./useConnectionForm";

type CredentialsStepProps = {
  engine: DatabaseEngine;
  values: ConnectionFormValues;
  setValue: SetConnectionValue;
  hasStoredPassword: boolean;
};

export function CredentialsStep({
  engine,
  values,
  setValue,
  hasStoredPassword,
}: CredentialsStepProps) {
  const { t } = useTranslation();
  const passwordPlaceholder = hasStoredPassword ? t("connectionForm.passwordSaved") : "••••••••";

  return (
    <>
      <Section icon="key" title={t("connectionForm.credentials")}>
        <FormField label={t("connectionForm.user")} htmlFor="user">
          <Input
            variant="form"
            id="user"
            isMono
            autoFocus
            autoComplete="off"
            placeholder={getEngineInfo(engine).userPlaceholder}
            value={values.user}
            onChange={(event) => setValue("user", event.target.value)}
          />
        </FormField>
        <FormField label={t("connectionForm.password")} htmlFor="password">
          <PasswordInput
            id="password"
            placeholder={passwordPlaceholder}
            value={values.password}
            onChange={(password) => setValue("password", password)}
          />
        </FormField>
        <Checkbox
          isChecked={values.shouldSavePassword}
          onChange={(isChecked) => setValue("shouldSavePassword", isChecked)}
        >
          {t("connectionForm.savePassword")}
        </Checkbox>
        <ReadOnlyCheckbox
          isChecked={values.isReadOnly}
          onChange={(isChecked) => setValue("isReadOnly", isChecked)}
        />
      </Section>
      <div className="flex min-w-0 flex-col gap-4">
        <IdentificationSection
          target={`${values.host}:${values.port}`}
          values={values}
          setValue={setValue}
        />
        <InfoNote icon="lock" text={t("connectionForm.vaultHint")} />
      </div>
    </>
  );
}
