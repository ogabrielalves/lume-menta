import type { ReactNode } from "react";
import { useTranslation } from "@/hooks/useTranslation";

export type FormFieldProps = {
  label: string;
  htmlFor: string;
  isOptional?: boolean;
  children: ReactNode;
};

export function FormField({ label, htmlFor, isOptional = false, children }: FormFieldProps) {
  const { t } = useTranslation();

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label
        htmlFor={htmlFor}
        className="text-3xs font-semibold tracking-caps text-muted uppercase"
      >
        {label}
        {isOptional && (
          <span className="ml-1.5 font-normal tracking-normal text-dim normal-case">
            {t("common.optional")}
          </span>
        )}
      </label>
      {children}
    </div>
  );
}
