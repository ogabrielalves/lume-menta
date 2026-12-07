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
    <div className="rounded-[22px] border border-line bg-card shadow-card">
      <div className="flex items-center gap-4 px-5 py-4">
        <span className="flex text-accent-strong">
          <Icon name={icon} size="lg" />
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
          <span id={id} className="flex items-center gap-2 text-sm font-semibold">
            {title}
            {badge}
          </span>
          <span className="text-[12.5px] text-dim">{description}</span>
        </div>
        <Switch isOn={isOn} isDisabled={isDisabled} labelledBy={id} onToggle={onToggle} />
      </div>
      {shouldShowDetails && (
        <div className="flex animate-expand flex-col gap-4 border-t border-line px-5 pt-[18px] pb-5">
          {children}
        </div>
      )}
    </div>
  );
}
