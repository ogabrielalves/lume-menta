import type { ReactNode } from "react";
import { Switch } from "@/components/atoms/Switch";
import { Icon } from "@/components/particles/Icon";
import type { IconName } from "@/components/particles/Icon";

type ToggleCardProps = {
  id: string;
  icon: IconName;
  title: string;
  description: string;
  isOn: boolean;
  isDisabled?: boolean;
  badge?: ReactNode;
  onToggle: () => void;
  children?: ReactNode;
};

export function ToggleCard({
  id,
  icon,
  title,
  description,
  isOn,
  isDisabled = false,
  badge,
  onToggle,
  children,
}: ToggleCardProps) {
  const shouldShowDetails = isOn && children !== undefined;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-3 rounded-lg border border-line bg-card px-3.5 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-md border border-line-strong bg-field text-accent-strong">
          <Icon name={icon} size="lg" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span id={id} className="flex items-center gap-2 text-[13px] font-semibold">
            {title}
            {badge}
          </span>
          <span className="text-xs text-muted">{description}</span>
        </div>
        <Switch isOn={isOn} isDisabled={isDisabled} labelledBy={id} onToggle={onToggle} />
      </div>
      {shouldShowDetails && (
        <div className="animate-expand rounded-lg border border-l-2 border-line border-l-accent-strong bg-card px-3.5 py-3">
          {children}
        </div>
      )}
    </div>
  );
}
