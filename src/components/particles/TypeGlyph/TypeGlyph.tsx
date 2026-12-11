import type { ReactNode } from "react";
import type { TypeKind } from "@/utils/columnTypes";

const GLYPH_PATHS: Record<TypeKind, ReactNode> = {
  int: <path d="M5.6 3.2 4 12.8M11.2 3.2 9.6 12.8M2.6 6.4h11M2.2 9.6h11" />,
  num: (
    <path d="M6.4 6.4a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0zM14 6.4a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0zM7.6 11.6h.8" />
  ),
  money: (
    <path d="M8 2.6v10.8M10.8 5.2a2.6 2.6 0 0 0-2.8-1.4c-1.6 0-2.8.9-2.8 2.2 0 1.5 1.4 1.9 2.8 2.2 1.4.3 2.8.7 2.8 2.2 0 1.3-1.2 2.2-2.8 2.2a2.9 2.9 0 0 1-2.9-1.5" />
  ),
  text: <path d="M3 4.2h10M8 4.2v7.6M5.8 11.8h4.4" />,
  ts: <path d="M13.6 8A5.6 5.6 0 1 1 2.4 8a5.6 5.6 0 0 1 11.2 0zM8 4.8V8l2.4 1.8" />,
  bool: <path d="M2.4 5.2h11.2v5.6H2.4zM10.8 8a2 2 0 1 1-4 0 2 2 0 0 1 4 0z" />,
  json: (
    <path d="M6.6 3.2H5.2a1 1 0 0 0-1 1v2.6L2.8 8l1.4 1.2v2.6a1 1 0 0 0 1 1h1.4M9.4 3.2h1.4a1 1 0 0 1 1 1v2.6L13.2 8l-1.4 1.2v2.6a1 1 0 0 1-1 1H9.4" />
  ),
  uuid: <path d="M8 2.6 13.6 5.6v4.8L8 13.4 2.4 10.4V5.6z" />,
};

export type TypeGlyphProps = {
  kind: TypeKind;
};

export function TypeGlyph({ kind }: TypeGlyphProps) {
  return (
    <svg
      className="size-3.5 shrink-0"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {GLYPH_PATHS[kind]}
    </svg>
  );
}
