import { Checkbox } from "@/components/atoms/Checkbox";
import { useTranslation } from "@/hooks/useTranslation";
import type { DatabaseEngine } from "@/utils/engines";
import { isCassandra } from "@/utils/sql";
import { CertificateFields } from "./CertificateFields";
import { SshFields } from "./SshFields";
import { ToggleCard } from "./ToggleCard";
import type { ConnectionFormValues, SetConnectionValue } from "./useConnectionForm";

type SecurityStepProps = {
  engine: DatabaseEngine;
  values: ConnectionFormValues;
  setValue: SetConnectionValue;
  hasStoredSecret: boolean;
};

export function SecurityStep({ engine, values, setValue, hasStoredSecret }: SecurityStepProps) {
  const { t } = useTranslation();

  return (
    <>
      <ToggleCard
        id="ssl-title"
        icon="lock"
        title="TLS / SSL"
        description={t("connectionForm.sslDescription")}
        isOn={values.isSslEnabled}
        onToggle={() => setValue("isSslEnabled", !values.isSslEnabled)}
      >
        <Checkbox
          isChecked={values.shouldRejectUnauthorized}
          onChange={(isChecked) => setValue("shouldRejectUnauthorized", isChecked)}
        >
          {t("connectionForm.rejectUnauthorized")}
        </Checkbox>
        {isCassandra(engine) && <CertificateFields values={values} setValue={setValue} />}
      </ToggleCard>
      <ToggleCard
        id="ssh-title"
        icon="tunnel"
        title={t("connectionForm.sshTunnel")}
        description={t("connectionForm.sshDescription")}
        isOn={values.isSshEnabled}
        onToggle={() => setValue("isSshEnabled", !values.isSshEnabled)}
      >
        <SshFields values={values} setValue={setValue} hasStoredSecret={hasStoredSecret} />
      </ToggleCard>
    </>
  );
}
