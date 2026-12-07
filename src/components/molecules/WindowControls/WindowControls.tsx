import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";
import type { IconName } from "../../particles/Icon";

export type WindowControlsProps = {
  label: string;
  minimizeLabel: string;
  maximizeLabel: string;
  closeLabel: string;
  isMaximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
};

type WindowButtonProps = {
  icon: IconName;
  label: string;
  isDanger: boolean;
  onClick: () => void;
};

function WindowButton({ icon, label, isDanger, onClick }: WindowButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={cx(
        "flex size-8 items-center justify-center rounded-[10px] border-0 bg-transparent text-dim",
        isDanger ? "hover:bg-danger-solid hover:text-danger-ink" : "hover:bg-hover hover:text-fg",
      )}
    >
      <Icon name={icon} size="sm" strokeWidth={1.8} />
    </button>
  );
}

export function WindowControls({
  label,
  minimizeLabel,
  maximizeLabel,
  closeLabel,
  isMaximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}: WindowControlsProps) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-1">
      <WindowButton icon="minus" label={minimizeLabel} isDanger={false} onClick={onMinimize} />
      <WindowButton
        icon={isMaximized ? "restore" : "maximize"}
        label={maximizeLabel}
        isDanger={false}
        onClick={onToggleMaximize}
      />
      <WindowButton icon="close" label={closeLabel} isDanger onClick={onClose} />
    </div>
  );
}
