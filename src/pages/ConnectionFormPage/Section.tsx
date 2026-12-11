import type { ReactNode } from "react";
import { Icon } from "@/components/particles/Icon";
import type { IconName } from "@/components/particles/Icon";

type SectionProps = {
  icon: IconName;
  title: string;
  children: ReactNode;
};

export function Section({ icon, title, children }: SectionProps) {
  return (
    <section className="flex flex-col gap-4 rounded-[22px] border border-line bg-card px-[22px] py-5 shadow-card">
      <h2 className="flex items-center gap-2.5 font-mono text-2xs font-medium tracking-caps text-dim uppercase">
        <span className="flex text-muted">
          <Icon name={icon} />
        </span>
        {title}
        <span className="h-px flex-1 bg-line" />
      </h2>
      {children}
    </section>
  );
}
