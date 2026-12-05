import type { ReactNode } from "react";

export type EmptyStateProps = {
  message: string;
  title?: string;
  children?: ReactNode;
};

export function EmptyState({ message, title, children }: EmptyStateProps) {
  const hasTitle = title !== undefined;

  return (
    <div className="flex flex-col items-center justify-center gap-3 p-8 text-center">
      {hasTitle && <h2 className="text-xl font-bold tracking-tight">{title}</h2>}
      <p className="max-w-sm leading-relaxed text-muted">{message}</p>
      {children}
    </div>
  );
}
