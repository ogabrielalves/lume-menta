import type { ReactNode } from "react";

export type SplitPaneLayoutProps = {
  panel?: ReactNode;
  children: ReactNode;
};

export function SplitPaneLayout({ panel, children }: SplitPaneLayoutProps) {
  return (
    <div className="flex min-h-0 flex-1">
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      {panel}
    </div>
  );
}
