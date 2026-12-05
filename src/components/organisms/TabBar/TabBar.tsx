import type { ReactNode } from "react";
import { IconButton } from "../../atoms/IconButton";

export type TabBarProps = {
  label: string;
  addLabel: string;
  onAdd: () => void;
  children: ReactNode;
};

export function TabBar({ label, addLabel, onAdd, children }: TabBarProps) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex h-10 shrink-0 items-stretch overflow-x-auto border-b border-line bg-panel"
    >
      {children}
      <span className="flex items-center px-1.5">
        <IconButton icon="plus" label={addLabel} tone="muted" onClick={onAdd} />
      </span>
    </div>
  );
}
