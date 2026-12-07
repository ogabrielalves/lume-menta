import type { ReactNode } from "react";
import { cx } from "@/utils/classNames";
import { StarField } from "../../particles/StarField";

export type AppShellProps = {
  rail: ReactNode;
  topBar: ReactNode;
  isMaximized: boolean;
  children: ReactNode;
};

export function AppShell({ rail, topBar, isMaximized, children }: AppShellProps) {
  return (
    <div
      className={cx(
        "relative flex h-full min-h-0 overflow-hidden bg-backdrop",
        !isMaximized && "rounded-window border border-window-line",
      )}
    >
      <StarField />
      <div className="relative z-10 flex min-h-0 min-w-0 flex-1 bg-window shadow-window">
        {rail}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {topBar}
          <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        </div>
      </div>
    </div>
  );
}
