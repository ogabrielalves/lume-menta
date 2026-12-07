import { Icon } from "@/components/particles/Icon";
import type { IconName } from "@/components/particles/Icon";
import { cx } from "@/utils/classNames";

export type StatTone = "sky" | "magenta" | "warn" | "accent";

export type Stat = {
  label: string;
  value: string;
  hint: string;
  icon: IconName;
  tone: StatTone;
  isHintHighlighted: boolean;
};

type StatsRowProps = {
  stats: Stat[];
};

const TONE_CLASSES: Record<StatTone, string> = {
  sky: "text-sky",
  magenta: "text-magenta",
  warn: "text-warn",
  accent: "text-accent-strong",
};

export function StatsRow({ stats }: StatsRowProps) {
  return (
    <div className="grid shrink-0 grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-4">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex min-w-0 flex-col rounded-2xl border border-line bg-card px-5 py-[18px] shadow-card"
        >
          <span className="flex items-center justify-between text-[12.5px] text-muted">
            {stat.label}
            <span className={cx("flex w-7 justify-center", TONE_CLASSES[stat.tone])}>
              <Icon name={stat.icon} size="lg" />
            </span>
          </span>
          <span className="mt-2 mb-1.5 font-mono text-[34px] leading-tight font-semibold">
            {stat.value}
          </span>
          <span
            className={cx(
              "truncate text-xs",
              stat.isHintHighlighted ? "text-accent-strong" : "text-dim",
            )}
          >
            {stat.hint}
          </span>
        </div>
      ))}
    </div>
  );
}
