import { cx } from "@/utils/classNames";

export type Stat = {
  label: string;
  value: string;
  hint: string;
  isHintHighlighted: boolean;
};

type StatsRowProps = {
  stats: Stat[];
};

export function StatsRow({ stats }: StatsRowProps) {
  return (
    <div className="flex shrink-0 gap-3">
      {stats.map((stat) => (
        <div
          key={stat.label}
          className="flex min-w-0 flex-1 flex-col gap-[5px] rounded-[14px] border border-line bg-card px-[17px] py-[15px]"
        >
          <span className="text-[11.5px] text-muted">{stat.label}</span>
          <span className="font-mono text-[25px] font-semibold tracking-tighter">{stat.value}</span>
          <span
            className={cx(
              "truncate text-[11px]",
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
