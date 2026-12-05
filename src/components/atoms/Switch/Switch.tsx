import { cx } from "@/utils/classNames";

export type SwitchProps = {
  isOn: boolean;
  onToggle: () => void;
  labelledBy: string;
  isDisabled?: boolean;
};

export function Switch({ isOn, onToggle, labelledBy, isDisabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-labelledby={labelledBy}
      disabled={isDisabled}
      onClick={onToggle}
      className={cx(
        "flex h-[22px] w-[38px] shrink-0 items-center rounded-full border-0 p-[3px] disabled:cursor-not-allowed disabled:opacity-50",
        isOn ? "bg-accent" : "bg-line-strong",
      )}
    >
      <span
        className={cx(
          "size-4 rounded-full transition-transform duration-200",
          isOn ? "translate-x-4 bg-accent-ink" : "translate-x-0 bg-muted",
        )}
      />
    </button>
  );
}
