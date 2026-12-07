import type { JsonValue } from "@/types/generated/serde_json/JsonValue";
import { useTranslation } from "@/hooks/useTranslation";
import { IconButton } from "../../atoms/IconButton";

type JsonRecord = Record<string, JsonValue>;

export type JsonViewerProps = {
  rowLabel: string | null;
  data: JsonRecord | JsonRecord[] | null;
  onCopy: () => void;
  onClose: () => void;
};

type JsonValueViewProps = { value: JsonValue };

function JsonValueView({ value }: JsonValueViewProps) {
  const isNull = value === null;
  const isText = typeof value === "string";
  const isPrimitive = typeof value === "number" || typeof value === "boolean";

  if (isNull) return <span className="text-dim">null</span>;
  if (isText)
    return <span className="font-semibold break-all text-fg">{JSON.stringify(value)}</span>;
  if (isPrimitive) return <span className="text-accent-strong">{String(value)}</span>;
  return (
    <span className="break-all">{JSON.stringify(value, null, 2).split("\n").join("\n  ")}</span>
  );
}

type JsonObjectViewProps = { record: JsonRecord; hasComma?: boolean; indentClass?: string };

function JsonObjectView({ record, hasComma = false, indentClass = "" }: JsonObjectViewProps) {
  const entries = Object.entries(record);

  return (
    <div className={indentClass}>
      <div>{"{"}</div>
      {entries.map(([key, value], index) => {
        const isLast = index === entries.length - 1;

        return (
          <div key={key} className="pl-5">
            <span className="break-all text-muted">{JSON.stringify(key)}</span>
            {": "}
            <JsonValueView value={value} />
            {isLast ? "" : ","}
          </div>
        );
      })}
      <div>
        {"}"}
        {hasComma ? "," : ""}
      </div>
    </div>
  );
}

export function JsonViewer({ rowLabel, data, onCopy, onClose }: JsonViewerProps) {
  const { t } = useTranslation();
  const hasData = data !== null;
  const isList = Array.isArray(data);

  return (
    <aside
      aria-label={t("jsonViewer.label")}
      className="flex min-h-0 w-[364px] max-w-2/5 shrink-0 animate-slide-in flex-col border-l border-line bg-panel"
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line pr-2 pl-4">
        <h2 className="flex min-w-0 flex-1 items-center gap-1.5 text-3xs font-semibold tracking-caps text-muted uppercase">
          <span className="size-1 bg-accent-strong" />
          {rowLabel ? t("jsonViewer.rowAsJson", { row: rowLabel }) : t("jsonViewer.noRow")}
        </h2>
        <IconButton
          icon="copy"
          label={t("jsonViewer.copy")}
          tone="muted"
          onClick={onCopy}
          disabled={!hasData}
        />
        <IconButton icon="close" label={t("jsonViewer.close")} tone="muted" onClick={onClose} />
      </div>

      <div className="min-w-0 flex-1 overflow-auto p-4 font-mono text-xs leading-relaxed">
        {hasData ? (
          <div className="rounded-lg border border-line bg-editor p-4 whitespace-pre-wrap text-fg-soft">
            {isList ? (
              <>
                <div>[</div>
                {data.map((record, index) => (
                  <JsonObjectView
                    key={index}
                    record={record}
                    indentClass="pl-5"
                    hasComma={index < data.length - 1}
                  />
                ))}
                <div>]</div>
              </>
            ) : (
              <JsonObjectView record={data} />
            )}
          </div>
        ) : (
          <p className="font-sans text-sm text-muted">{t("jsonViewer.empty")}</p>
        )}
      </div>

      <p className="border-t border-line px-4 py-3 text-xs leading-normal text-dim">
        {t("jsonViewer.hint")}
      </p>
    </aside>
  );
}
