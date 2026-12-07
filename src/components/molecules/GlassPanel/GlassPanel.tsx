import type { ReactNode } from "react";

export type GlassPanelProps = {
  children: ReactNode;
};

export function GlassPanel({ children }: GlassPanelProps) {
  return (
    <section className="rounded-[20px] border border-line bg-card shadow-card">{children}</section>
  );
}
