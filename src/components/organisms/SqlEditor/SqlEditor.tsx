import { useTranslation } from "@/hooks/useTranslation";
import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { HighlightedSql } from "../../molecules/HighlightedSql";

export type SqlEditorProps = {
  value: string;
  onChange: (value: string) => void;
  onRun: () => void;
  onSave?: () => void;
  onSelectionChange: (selectedText: string) => void;
};

const MIN_LINE_COUNT = 5;
const INDENT = "  ";

export function SqlEditor({ value, onChange, onRun, onSave, onSelectionChange }: SqlEditorProps) {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lineCount = Math.max(MIN_LINE_COUNT, value.split("\n").length);

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const isRunShortcut = event.key === "Enter" && (event.ctrlKey || event.metaKey);
    const isIndentKey = event.key === "Tab";
    const isSaveShortcut = event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey);

    if (isRunShortcut) {
      event.preventDefault();
      onRun();
      return;
    }

    if (isSaveShortcut) {
      event.preventDefault();
      onSave?.();
      return;
    }

    if (isIndentKey) {
      event.preventDefault();
      const element = event.currentTarget;
      const { selectionStart, selectionEnd } = element;
      onChange(value.slice(0, selectionStart) + INDENT + value.slice(selectionEnd));
      requestAnimationFrame(() => {
        element.setSelectionRange(selectionStart + INDENT.length, selectionStart + INDENT.length);
      });
    }
  }

  function handleSelect(element: HTMLTextAreaElement) {
    onSelectionChange(value.slice(element.selectionStart, element.selectionEnd));
  }

  return (
    <div
      className="flex min-h-0 flex-1 overflow-auto rounded-2xl border border-line-strong bg-editor py-3.5 font-mono text-[13.5px] leading-7"
      onClick={() => textareaRef.current?.focus()}
    >
      <div
        aria-hidden="true"
        className="w-14 shrink-0 pr-5 text-right text-xs leading-7 text-dim select-none"
      >
        {Array.from({ length: lineCount }, (_, index) => (
          <div key={index}>{index + 1}</div>
        ))}
      </div>
      <div className="relative shrink-0 grow">
        <pre
          aria-hidden="true"
          className="pointer-events-none m-0 min-h-full pr-5 whitespace-pre text-fg"
        >
          <HighlightedSql sql={value} />
          {"\n"}
        </pre>
        <textarea
          ref={textareaRef}
          value={value}
          aria-label={t("sqlEditor.label")}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={handleKeyDown}
          onSelect={(event) => handleSelect(event.currentTarget)}
          className="absolute inset-0 size-full resize-none overflow-hidden border-0 bg-transparent pr-5 whitespace-pre text-transparent caret-accent-strong outline-none"
        />
      </div>
    </div>
  );
}
