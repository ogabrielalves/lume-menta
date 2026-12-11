import { useTranslation } from "@/hooks/useTranslation";

export type SummaryRow = {
  label: string;
  value: string;
  color?: string;
};

type SummaryCardProps = {
  title: string;
  rows: SummaryRow[];
  onEdit: () => void;
};

export function SummaryCard({ title, rows, onEdit }: SummaryCardProps) {
  const { t } = useTranslation();

  return (
    <section className="rounded-[22px] border border-line bg-card px-5 pt-4 pb-1.5 shadow-card">
      <div className="mb-1.5 flex items-center justify-between">
        <h2 className="font-mono text-2xs font-medium tracking-caps text-dim uppercase">{title}</h2>
        <button
          type="button"
          aria-label={t("connectionForm.editSection", { name: title })}
          onClick={onEdit}
          className="border-0 bg-transparent px-1 text-[13px] font-semibold text-accent-strong hover:underline"
        >
          {t("connectionForm.edit")}
        </button>
      </div>
      <dl className="m-0 flex flex-col">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex h-10 items-center justify-between gap-3 border-b border-line last:border-b-0"
          >
            <dt className="shrink-0 font-mono text-2xs font-medium tracking-[0.12em] text-dim uppercase">
              {row.label}
            </dt>
            <dd className="m-0 flex min-w-0 items-center gap-2 font-mono text-[13px] font-medium">
              {row.color && (
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: row.color }}
                />
              )}
              <span title={row.value} className="truncate">
                {row.value}
              </span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
