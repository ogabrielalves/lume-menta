import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";

export type SearchInputProps = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  variant?: "default" | "surface";
  list?: string;
};

export function SearchInput({
  value,
  onChange,
  label,
  placeholder = label,
  variant = "default",
  list,
}: SearchInputProps) {
  return (
    <label
      className={cx(
        "flex h-10 items-center gap-2.5 rounded-xl border border-line-strong px-3.5 text-dim shadow-card focus-within:border-accent-strong",
        variant === "surface" ? "bg-card" : "bg-field",
      )}
    >
      <Icon name="search" />
      <input
        aria-label={label}
        placeholder={placeholder}
        value={value}
        list={list}
        onChange={(event) => onChange(event.target.value)}
        className="min-w-0 flex-1 border-0 bg-transparent text-[13.5px] text-fg outline-none"
      />
    </label>
  );
}
