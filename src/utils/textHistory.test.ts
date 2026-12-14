import { describe, expect, it } from "vitest";
import { EMPTY_HISTORY, recordChange, redo, undo } from "./textHistory";
import type { TextHistory } from "./textHistory";

function type(history: TextHistory, from: string, text: string, time: number) {
  let value = from;
  let next = history;

  for (const character of text) {
    next = recordChange(next, value, value + character, time);
    value += character;
  }

  return { history: next, value };
}

describe("textHistory", () => {
  it("undoes one word at a time", () => {
    const typed = type(EMPTY_HISTORY, "", "select name", 0);
    const first = undo(typed.history, typed.value);
    const second = first && undo(first.history, first.value);

    expect(first?.value).toBe("select");
    expect(second?.value).toBe("");
  });

  it("separates edits made after a pause", () => {
    const first = type(EMPTY_HISTORY, "", "abc", 0);
    const second = type(first.history, first.value, "def", 5000);

    expect(undo(second.history, second.value)?.value).toBe("abc");
  });

  it("restores a replaced selection and places the caret after it", () => {
    const history = recordChange(EMPTY_HISTORY, "select * from a", "x", 0);
    const step = undo(history, "x");

    expect(step?.value).toBe("select * from a");
    expect(step?.caret).toBe(15);
  });

  it("redoes what was undone until a new edit happens", () => {
    const history = recordChange(EMPTY_HISTORY, "", "select", 0);
    const undone = undo(history, "select");
    const redone = undone && redo(undone.history, undone.value);
    const edited = undone && recordChange(undone.history, "", "drop", 0);

    expect(redone?.value).toBe("select");
    expect(edited && redo(edited, "drop")).toBeNull();
  });

  it("returns nothing when there is no history", () => {
    expect(undo(EMPTY_HISTORY, "a")).toBeNull();
    expect(redo(EMPTY_HISTORY, "a")).toBeNull();
  });
});
