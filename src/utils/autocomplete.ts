import { isMysql, isSqlKeyword, quoteIdentifier, tokenizeSql } from "./sql";

export type Completion = { label: string; insertText: string };
export type CompletionMatch = { start: number; items: Completion[] };

const MAX_ITEMS = 8;
const TYPED_WORD = /["`]?[A-Za-z_][A-Za-z0-9_]*$/;
const POSTGRES_PLAIN_NAME = /^[a-z_][a-z0-9_]*$/;
const MYSQL_PLAIN_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_NAMES = new Set(["user"]);

export function buildTableCompletions(tables: string[], engine: string): Completion[] {
  const plainName = isMysql(engine) ? MYSQL_PLAIN_NAME : POSTGRES_PLAIN_NAME;

  return tables.map((table) => {
    const isReserved = isSqlKeyword(table) || RESERVED_NAMES.has(table.toLowerCase());
    const shouldQuote = isReserved || !plainName.test(table);

    return { label: table, insertText: shouldQuote ? quoteIdentifier(table, engine) : table };
  });
}

function isInsideStringOrComment(textBeforeCaret: string): boolean {
  const tokens = tokenizeSql(textBeforeCaret);
  const lastKind = tokens[tokens.length - 1]?.kind;

  return lastKind === "string" || lastKind === "comment";
}

export function findCompletions(
  sql: string,
  caret: number,
  completions: Completion[],
): CompletionMatch | null {
  const textBeforeCaret = sql.slice(0, caret);
  const typed = textBeforeCaret.match(TYPED_WORD)?.[0];
  const isInsideWord = /[A-Za-z0-9_]/.test(sql.charAt(caret));

  if (!typed || isInsideWord) return null;

  const word = typed.replace(/^["`]/, "").toLowerCase();
  const isKeyword = isSqlKeyword(word);

  if (isKeyword || isInsideStringOrComment(textBeforeCaret)) return null;

  const startsWithWord = (item: Completion) => item.label.toLowerCase().startsWith(word);
  const matches = completions.filter((item) => item.label.toLowerCase().includes(word));
  const items = [
    ...matches.filter(startsWithWord),
    ...matches.filter((item) => !startsWithWord(item)),
  ].slice(0, MAX_ITEMS);
  const isAlreadyComplete = items.some((item) => item.insertText === typed);
  const hasNothingToSuggest = items.length === 0 || isAlreadyComplete;

  if (hasNothingToSuggest) return null;

  return { start: caret - typed.length, items };
}
