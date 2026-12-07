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
    <div className="flex min-w-0 flex-col gap-2">
      <label
        htmlFor={htmlFor}
        className="font-mono text-2xs font-medium tracking-[0.12em] text-dim uppercase"
      >
        {label}
        {isOptional && (
          <span className="ml-1.5 font-sans font-normal tracking-normal text-faint normal-case">
            {t("common.optional")}
          </span>
        )}
      </label>
      {children}
    </div>
  );
}
