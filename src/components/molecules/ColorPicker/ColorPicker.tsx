export type ColorOption = { label: string; value: string };

export type ColorPickerProps = {
  label: string;
  colors: ColorOption[];
  value: string;
  onChange: (value: string) => void;
};

export function ColorPicker({ label, colors, value, onChange }: ColorPickerProps) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap">
      {colors.map((color) => {
        const isSelected = color.value === value;

        return (
          <button
            key={color.value}
            type="button"
            aria-label={color.label}
            aria-pressed={isSelected}
            onClick={() => onChange(color.value)}
            className="flex size-11 items-center justify-center rounded-full border-0 bg-transparent"
          >
            <span
              className={`size-6 rounded-full border-2 border-card outline-2 outline-offset-2 ${
                isSelected ? "outline-fg" : "outline-transparent"
              }`}
              style={{ backgroundColor: color.value }}
            />
          </button>
        );
      })}
    </div>
  );
}
