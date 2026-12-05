import type { ReactNode } from "react";

export type AppShellProps = {
  rail: ReactNode;
  topBar: ReactNode;
  children: ReactNode;
};

export function AppShell({ rail, topBar, children }: AppShellProps) {
  return (
    <div className="flex h-full min-h-0 bg-app">
      {rail}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {topBar}
        <main className="flex min-h-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
