import { cx } from "@/utils/classNames";

export type SuggestionListProps = {
  label: string;
  items: string[];
  activeIndex: number;
  top: number;
  left: number;
  onSelect: (index: number) => void;
};

export function SuggestionList({
  label,
  items,
  activeIndex,
  top,
  left,
  onSelect,
}: SuggestionListProps) {
  return (
    <div
      role="listbox"
      aria-label={label}
      className="fixed z-30 flex min-w-52 flex-col rounded-xl border border-line-strong bg-raised p-1 font-mono text-xs shadow-menu"
      style={{ top, left }}
    >
      {items.map((item, index) => (
        <button
          key={item}
          type="button"
          role="option"
          aria-selected={index === activeIndex}
          tabIndex={-1}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => onSelect(index)}
          className={cx(
            "h-7 rounded-lg border-0 px-2.5 text-left text-fg",
            index === activeIndex ? "bg-hover" : "bg-transparent",
          )}
        >
          {item}
        </button>
      ))}
    </div>
  );
}
