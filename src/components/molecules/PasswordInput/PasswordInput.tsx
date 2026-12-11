import { useState } from "react";
import { useTranslation } from "@/hooks/useTranslation";
import { IconButton } from "../../atoms/IconButton";

export type PasswordInputProps = {
  id: string;
  value: string;
  placeholder: string;
  onChange: (value: string) => void;
};

export function PasswordInput({ id, value, placeholder, onChange }: PasswordInputProps) {
  const { t } = useTranslation();
  const [isVisible, setIsVisible] = useState(false);

  return (
    <div className="flex h-11 items-center rounded-2xl border border-line-strong bg-chip pr-1 focus-within:border-accent-strong">
      <input
        id={id}
        type={isVisible ? "text" : "password"}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-full min-w-0 flex-1 border-0 bg-transparent pl-3.5 font-mono text-[13.5px] text-fg outline-none"
      />
      <IconButton
        icon={isVisible ? "eyeOff" : "eye"}
        label={t("connectionForm.togglePassword")}
        tone="muted"
        onClick={() => setIsVisible(!isVisible)}
      />
    </div>
  );
}
