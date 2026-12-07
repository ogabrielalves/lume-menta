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
        "flex h-[26px] w-[46px] shrink-0 items-center rounded-full border p-[3px] disabled:cursor-not-allowed disabled:opacity-50",
        isOn ? "border-accent bg-accent" : "border-line-strong bg-chip",
      )}
    >
      <span
        className={cx(
          "size-[18px] rounded-full transition-transform duration-200",
          isOn ? "translate-x-5 bg-accent-ink" : "translate-x-0 bg-dim",
        )}
      />
    </button>
  );
}
