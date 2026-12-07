import { useTranslation } from "@/hooks/useTranslation";
import type { ReactNode } from "react";
import { cx } from "@/utils/classNames";

export type TopBarProps = {
  crumbs: string[];
  children?: ReactNode;
};

export function TopBar({ crumbs, children }: TopBarProps) {
  const { t } = useTranslation();
  const lastIndex = crumbs.length - 1;

  return (
    <header className="flex h-[54px] shrink-0 items-center gap-4 border-b border-line bg-panel pr-[18px] pl-4">
      <nav aria-label={t("topBar.breadcrumb")} className="flex min-w-0 items-center gap-0.5">
        {crumbs.map((crumb, index) => {
          const isLast = index === lastIndex;

          return (
            <span key={`${crumb}-${index}`} className="flex items-center gap-0.5">
              {index > 0 && <span className="text-xs text-dim">/</span>}
              <span
                className={cx(
                  "truncate px-[7px] py-1 text-[12.5px]",
                  isLast ? "font-semibold text-fg" : "font-medium text-muted",
                )}
              >
                {crumb}
              </span>
            </span>
          );
        })}
      </nav>
      <div className="flex min-w-0 flex-1 items-center justify-end gap-2">{children}</div>
    </header>
  );
}
