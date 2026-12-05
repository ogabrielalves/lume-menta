import type { ReactNode } from "react";

export type AppShellProps = {
  rail: ReactNode;
  topBar: ReactNode;
  background?: ReactNode;
  children: ReactNode;
};

export function AppShell({ rail, topBar, background, children }: AppShellProps) {
  return (
    <div className="flex h-full min-h-0 bg-app">
      {rail}
      <div className="relative flex min-h-0 min-w-0 flex-1 flex-col">
        {background}
        <div className="relative z-10 flex min-h-0 flex-1 flex-col">
          {topBar}
          <main className="flex min-h-0 flex-1 flex-col">{children}</main>
        </div>
      </div>
    </div>
  );
}
