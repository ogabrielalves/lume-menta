import type { ReactNode } from "react";

export type BeveledPanelProps = {
  children: ReactNode;
};

export function BeveledPanel({ children }: BeveledPanelProps) {
  return (
    <div className="bg-line-strong p-px [clip-path:polygon(0_0,calc(100%-14px)_0,100%_14px,100%_100%,0_100%)]">
      <div className="bg-card [clip-path:polygon(0_0,calc(100%-13px)_0,100%_13px,100%_100%,0_100%)]">
        {children}
      </div>
    </div>
  );
}
