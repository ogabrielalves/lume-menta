import type { ReactNode } from "react";
import { Badge } from "../../atoms/Badge";
import { SearchInput } from "../../molecules/SearchInput";

export type SidebarProps = {
  title: string;
  count: number;
  searchLabel: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  headerAction?: ReactNode;
  toolbar?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
};

export function Sidebar({
  title,
  count,
  searchLabel,
  searchValue,
  onSearchChange,
  headerAction,
  toolbar,
  footer,
  children,
}: SidebarProps) {
  return (
    <aside className="flex min-h-0 w-[280px] shrink-0 animate-fade-in flex-col border-r border-line bg-panel">
      <div className="flex flex-col gap-3 px-4 pt-4 pb-2">
        {toolbar}
        <SearchInput label={searchLabel} value={searchValue} onChange={onSearchChange} />
        <div className="flex items-center gap-2 px-1 pt-1.5">
          <h2 className="min-w-0 flex-1 truncate font-mono text-2xs font-medium tracking-caps text-dim uppercase">
            {title}
          </h2>
          <Badge variant="neutral">{count}</Badge>
          {headerAction}
        </div>
      </div>
      <nav
        aria-label={title}
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-auto px-3 pb-3"
      >
        {children}
      </nav>
      {footer}
    </aside>
  );
}
