import { useCallback } from "react";
import { Spinner } from "@/components/atoms/Spinner";
import { Icon } from "@/components/particles/Icon";
import { TypeGlyph } from "@/components/particles/TypeGlyph";
import { useAsyncData } from "@/hooks/useAsyncData";
import * as schemaService from "@/services/schemaService";
import { getTypeKind } from "@/utils/columnTypes";
import { useSqlContext } from "@/hooks/useSqlContext";

type TableColumnsListProps = {
  sessionId: string;
  table: string;
};

export function TableColumnsList({ sessionId, table }: TableColumnsListProps) {
  const { schema } = useSqlContext();
  const load = useCallback(
    () => schemaService.describeTable(sessionId, schema, table),
    [sessionId, schema, table],
  );
  const { data, error, isLoading } = useAsyncData(load);

  if (isLoading) {
    return (
      <div className="flex h-7 items-center pl-9">
        <Spinner />
      </div>
    );
  }

  if (error) return <p className="py-1 pl-9 text-2xs text-danger">{error}</p>;

  return (
    <ul className="flex flex-col pb-1 pl-5">
      {data?.columns.map((column) => (
        <li
          key={column.name}
          title={`${column.name} · ${column.typeName}`}
          className="flex h-7 items-center gap-2 border-l border-line pr-2 pl-3 text-xs text-fg-soft"
        >
          <span className="text-dim">
            <TypeGlyph kind={getTypeKind(column.typeName)} />
          </span>
          <span className="min-w-0 shrink-[1] truncate">{column.name}</span>
          {column.isPrimary && (
            <span className="text-warn">
              <Icon name="key" size="sm" />
            </span>
          )}
          <span className="ml-auto min-w-0 shrink-[100] truncate font-mono text-3xs text-dim">
            {column.typeName}
          </span>
        </li>
      ))}
    </ul>
  );
}
