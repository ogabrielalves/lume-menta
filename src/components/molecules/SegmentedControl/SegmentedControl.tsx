import { cx } from "@/utils/classNames";

export type SegmentedOption = {
  value: string;
  label: string;
  isDisabled?: boolean;
  hint?: string;
};

export type SegmentedControlProps = {
  label: string;
  options: SegmentedOption[];
  value: string;
  onChange: (value: string) => void;
};

export function SegmentedControl({ label, options, value, onChange }: SegmentedControlProps) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-0.5 rounded-xl border border-line bg-card p-[3px] shadow-card"
    >
      {options.map((option) => {
        const isSelected = option.value === value;

        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isSelected}
            disabled={option.isDisabled}
            title={option.hint}
            onClick={() => onChange(option.value)}
            className={cx(
              "h-[34px] rounded-[9px] border-0 px-3.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-45",
              isSelected
                ? "bg-chip text-fg shadow-switch"
                : "bg-transparent text-muted hover:text-fg",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
