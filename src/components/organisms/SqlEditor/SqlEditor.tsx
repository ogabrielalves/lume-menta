import { useTranslation } from "@/hooks/useTranslation";
import { useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { findCompletions } from "@/utils/autocomplete";
import type { Completion, CompletionMatch } from "@/utils/autocomplete";
import { EMPTY_HISTORY, recordChange, redo, undo } from "@/utils/textHistory";
import { HighlightedSql } from "../../molecules/HighlightedSql";
import { SuggestionList } from "../../molecules/SuggestionList";

export type SqlEditorProps = {
  value: string;
  completions: Completion[];
  onChange: (value: string) => void;
  onRun: () => void;
  onSave?: () => void;
  onSelectionChange: (selectedText: string) => void;
};

const MIN_LINE_COUNT = 5;
const INDENT = "  ";

type Suggestion = CompletionMatch & { activeIndex: number; top: number; left: number };

function getCaretPoint(element: HTMLTextAreaElement, caret: number) {
  const lines = element.value.slice(0, caret).split("\n");
  const style = getComputedStyle(element);
  const context = document.createElement("canvas").getContext("2d");
  if (context) context.font = `${style.fontSize} ${style.fontFamily}`;
  const textWidth = context?.measureText(lines[lines.length - 1]).width ?? 0;
  const rect = element.getBoundingClientRect();

  return {
    top: rect.top + lines.length * parseFloat(style.lineHeight),
    left: rect.left + textWidth,
  };
}

export function SqlEditor({
  value,
  completions,
  onChange,
  onRun,
  onSave,
  onSelectionChange,
}: SqlEditorProps) {
  const { t } = useTranslation();
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const historyRef = useRef(EMPTY_HISTORY);
  const lineCount = Math.max(MIN_LINE_COUNT, value.split("\n").length);

  const [suggestion, setSuggestion] = useState<Suggestion | null>(null);

  function commitChange(next: string) {
    historyRef.current = recordChange(historyRef.current, value, next, Date.now());
    onChange(next);
  }

  function restoreFromHistory(element: HTMLTextAreaElement, isRedo: boolean) {
    const travel = isRedo ? redo : undo;
    const step = travel(historyRef.current, value);

    if (!step) return;

    historyRef.current = step.history;
    setSuggestion(null);
    onChange(step.value);
    requestAnimationFrame(() => element.setSelectionRange(step.caret, step.caret));
  }

  function handleChange(element: HTMLTextAreaElement) {
    const caret = element.selectionStart;
    const match = findCompletions(element.value, caret, completions);
    commitChange(element.value);
    setSuggestion(
      match ? { ...match, activeIndex: 0, ...getCaretPoint(element, match.start) } : null,
    );
  }

  function applySuggestion(index: number) {
    const element = textareaRef.current;

    if (!element || !suggestion) return;

    const { insertText } = suggestion.items[index];
    const caret = suggestion.start + insertText.length;
    commitChange(
      value.slice(0, suggestion.start) + insertText + value.slice(element.selectionStart),
    );
    setSuggestion(null);
    requestAnimationFrame(() => element.setSelectionRange(caret, caret));
  }

  function handleSuggestionKey(event: KeyboardEvent<HTMLTextAreaElement>): boolean {
    const hasModifier = event.ctrlKey || event.metaKey || event.shiftKey;

    if (!suggestion || hasModifier) return false;

    const { activeIndex, items } = suggestion;
    const isAcceptKey = event.key === "Enter" || event.key === "Tab";
    const isCloseKey = event.key === "Escape";
    const isNextKey = event.key === "ArrowDown";
    const isPreviousKey = event.key === "ArrowUp";
    const isSuggestionKey = isAcceptKey || isCloseKey || isNextKey || isPreviousKey;

    if (!isSuggestionKey) return false;

    event.preventDefault();

    if (isAcceptKey) applySuggestion(activeIndex);
    if (isCloseKey) setSuggestion(null);

    if (isNextKey || isPreviousKey) {
      const step = isNextKey ? 1 : -1;
      setSuggestion({
        ...suggestion,
        activeIndex: (activeIndex + step + items.length) % items.length,
      });
    }

    return true;
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    const wasHandledBySuggestions = handleSuggestionKey(event);

    if (wasHandledBySuggestions) return;

    const isCaretKey = ["ArrowLeft", "ArrowRight", "Home", "End", "Enter"].includes(event.key);
    if (isCaretKey) setSuggestion(null);

    const isRunShortcut = event.key === "Enter" && (event.ctrlKey || event.metaKey);
    const isIndentKey = event.key === "Tab";
    const isSaveShortcut = event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey);

    const key = event.key.toLowerCase();
    const hasHistoryModifier = (event.ctrlKey || event.metaKey) && !event.altKey;
    const isUndoShortcut = hasHistoryModifier && key === "z" && !event.shiftKey;
    const isRedoShortcut = hasHistoryModifier && (key === "y" || (key === "z" && event.shiftKey));
    const isHistoryShortcut = isUndoShortcut || isRedoShortcut;

    if (isHistoryShortcut) {
      event.preventDefault();
      restoreFromHistory(event.currentTarget, isRedoShortcut);
      return;
    }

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
      commitChange(value.slice(0, selectionStart) + INDENT + value.slice(selectionEnd));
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
      onScroll={() => setSuggestion(null)}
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
          onChange={(event) => handleChange(event.target)}
          onClick={() => setSuggestion(null)}
          onBlur={() => setSuggestion(null)}
          onKeyDown={handleKeyDown}
          onSelect={(event) => handleSelect(event.currentTarget)}
          className="absolute inset-0 size-full resize-none overflow-hidden border-0 bg-transparent pr-5 whitespace-pre text-transparent caret-accent-strong outline-none"
        />
      </div>
      {suggestion && (
        <SuggestionList
          label={t("sqlEditor.suggestions")}
          items={suggestion.items.map((item) => item.label)}
          activeIndex={suggestion.activeIndex}
          top={suggestion.top}
          left={suggestion.left}
          onSelect={applySuggestion}
        />
      )}
    </div>
  );
}
