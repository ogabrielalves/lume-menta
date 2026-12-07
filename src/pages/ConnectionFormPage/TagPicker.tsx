import { useState } from "react";
import { Badge } from "@/components/atoms/Badge";
import { Icon } from "@/components/particles/Icon";
import { cx } from "@/utils/classNames";
import { addTag, getPresetTags, getTagTone, removeTag } from "@/utils/tags";
import { useTranslation } from "@/hooks/useTranslation";

type TagPickerProps = {
  tags: string[];
  onChange: (tags: string[]) => void;
};

export function TagPicker({ tags, onChange }: TagPickerProps) {
  const [draft, setDraft] = useState("");
  const [isAdding, setIsAdding] = useState(false);

  const { t } = useTranslation();
  const presetTags = getPresetTags(t);
  const customTags = tags.filter((tag) => !presetTags.includes(tag));
  const shownTags = [...presetTags, ...customTags];

  function handleToggle(tag: string) {
    const isSelected = tags.includes(tag);

    onChange(isSelected ? removeTag(tags, tag) : addTag(tags, tag));
  }

  function handleSubmit() {
    onChange(addTag(tags, draft));
    setDraft("");
    setIsAdding(false);
  }

  function handleKeyDown(key: string) {
    if (key === "Enter") handleSubmit();
    if (key === "Escape") {
      setDraft("");
      setIsAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-3xs font-semibold tracking-caps text-muted uppercase">
        {t("tags.title")}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">
        {shownTags.map((tag) => {
          const isSelected = tags.includes(tag);

          return (
            <button
              key={tag}
              type="button"
              aria-pressed={isSelected}
              onClick={() => handleToggle(tag)}
              className={cx(
                "flex items-center gap-1 rounded border-0 bg-transparent p-0",
                !isSelected && "opacity-45 hover:opacity-80",
              )}
            >
              <Badge variant={getTagTone(tag)} isUppercase>
                {tag}
                {isSelected && !presetTags.includes(tag) && <Icon name="close" size="sm" />}
              </Badge>
            </button>
          );
        })}
        {isAdding ? (
          <input
            autoFocus
            aria-label={t("tags.newName")}
            value={draft}
            maxLength={24}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Enter") event.preventDefault();
              handleKeyDown(event.key);
            }}
            onBlur={handleSubmit}
            className="h-6 w-32 rounded border border-line-strong bg-field px-2 text-xs text-fg"
          />
        ) : (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="h-6 rounded border border-dashed border-line-strong bg-transparent px-2 text-2xs text-muted hover:text-fg"
          >
            {t("tags.add")}
          </button>
        )}
      </div>
    </div>
  );
}
