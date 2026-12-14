type EditKind = "insert" | "delete" | "other";
type LastEdit = { kind: EditKind; caret: number; time: number };

export type TextHistory = {
  past: string[];
  future: string[];
  lastEdit: LastEdit | null;
};

export type HistoryStep = {
  history: TextHistory;
  value: string;
  caret: number;
};

const GROUP_PAUSE_MS = 1000;
const HISTORY_LIMIT = 500;

export const EMPTY_HISTORY: TextHistory = { past: [], future: [], lastEdit: null };

function getChangedRange(previous: string, next: string) {
  const shortest = Math.min(previous.length, next.length);
  let start = 0;
  let suffix = 0;

  while (start < shortest && previous[start] === next[start]) start += 1;

  while (
    suffix < shortest - start &&
    previous[previous.length - 1 - suffix] === next[next.length - 1 - suffix]
  ) {
    suffix += 1;
  }

  return { start, previousEnd: previous.length - suffix, nextEnd: next.length - suffix };
}

function getEditKind(removedLength: number, insertedLength: number): EditKind {
  const isTyping = removedLength === 0 && insertedLength === 1;
  const isErasing = removedLength === 1 && insertedLength === 0;

  if (isTyping) return "insert";
  if (isErasing) return "delete";
  return "other";
}

export function recordChange(
  history: TextHistory,
  previous: string,
  next: string,
  time: number,
): TextHistory {
  const isUnchanged = previous === next;

  if (isUnchanged) return history;

  const { start, previousEnd, nextEnd } = getChangedRange(previous, next);
  const kind = getEditKind(previousEnd - start, nextEnd - start);
  const { lastEdit } = history;
  const isSameKind = lastEdit?.kind === kind && kind !== "other";
  const isRecent = lastEdit !== null && time - lastEdit.time < GROUP_PAUSE_MS;
  const isAdjacent = lastEdit?.caret === start || lastEdit?.caret === previousEnd;
  const isNewWord = kind === "insert" && /\s/.test(next[start]);
  const shouldMerge = isSameKind && isRecent && isAdjacent && !isNewWord;

  return {
    past: shouldMerge ? history.past : [...history.past, previous].slice(-HISTORY_LIMIT),
    future: [],
    lastEdit: { kind, caret: nextEnd, time },
  };
}

export function undo(history: TextHistory, current: string): HistoryStep | null {
  const isEmpty = history.past.length === 0;

  if (isEmpty) return null;

  const value = history.past[history.past.length - 1];

  return {
    history: {
      past: history.past.slice(0, -1),
      future: [...history.future, current],
      lastEdit: null,
    },
    value,
    caret: getChangedRange(current, value).nextEnd,
  };
}

export function redo(history: TextHistory, current: string): HistoryStep | null {
  const isEmpty = history.future.length === 0;

  if (isEmpty) return null;

  const value = history.future[history.future.length - 1];

  return {
    history: {
      past: [...history.past, current],
      future: history.future.slice(0, -1),
      lastEdit: null,
    },
    value,
    caret: getChangedRange(current, value).nextEnd,
  };
}
