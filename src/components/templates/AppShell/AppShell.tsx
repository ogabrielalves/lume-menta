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
      data-tauri-drag-region
      className={cx(
        "relative flex h-full min-h-0 overflow-hidden bg-backdrop p-5",
        !isMaximized && "rounded-window",
      )}
    >
      <StarField />
      <div className="relative z-10 flex min-h-0 min-w-0 flex-1 overflow-hidden rounded-window border border-window-line bg-window shadow-window">
        {rail}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {topBar}
          <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        </div>
      </div>
    </div>
  );
}
