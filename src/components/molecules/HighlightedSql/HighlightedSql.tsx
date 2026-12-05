import { tokenizeSql } from "@/utils/sql";
import type { SqlTokenKind } from "@/utils/sql";

export type HighlightedSqlProps = {
  sql: string;
};

const TOKEN_CLASSES: Record<SqlTokenKind, string> = {
  plain: "",
  keyword: "font-medium text-accent-strong",
  function: "text-sky",
  string: "text-warn",
  number: "text-orange",
  comment: "text-faint",
};

export function HighlightedSql({ sql }: HighlightedSqlProps) {
  return (
    <>
      {tokenizeSql(sql).map((token, index) => (
        <span key={index} className={TOKEN_CLASSES[token.kind]}>
          {token.text}
        </span>
      ))}
    </>
  );
}
