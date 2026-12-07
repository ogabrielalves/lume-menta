import { useTranslation } from "@/hooks/useTranslation";
import type { ReactNode } from "react";
import { cx } from "@/utils/classNames";

export type TopBarProps = {
  crumbs: string[];
  windowControls: ReactNode;
  children?: ReactNode;
};

export function TopBar({ crumbs, windowControls, children }: TopBarProps) {
  const { t } = useTranslation();
  const lastIndex = crumbs.length - 1;

  return (
    <header
      data-tauri-drag-region
      className="flex h-14 shrink-0 items-center gap-4 border-b border-line bg-panel pr-3 pl-6 select-none"
    >
      <nav
        data-tauri-drag-region
        aria-label={t("topBar.breadcrumb")}
        className="flex min-w-0 items-center gap-3"
      >
        {crumbs.map((crumb, index) => {
          const isLast = index === lastIndex;

          return (
            <span
              data-tauri-drag-region
              key={`${crumb}-${index}`}
              className="flex items-center gap-3"
            >
              {index > 0 && (
                <span data-tauri-drag-region className="text-line-strong">
                  /
                </span>
              )}
              <span
                data-tauri-drag-region
                className={cx(
                  "truncate text-[13.5px]",
                  isLast ? "font-semibold text-fg" : "text-muted",
                )}
              >
                {crumb}
              </span>
            </span>
          );
        })}
      </nav>
      <div data-tauri-drag-region className="flex min-w-0 flex-1 items-center justify-end gap-2">
        {children}
      </div>
      <span className="h-6 w-px bg-line" />
      {windowControls}
    </header>
  );
}
