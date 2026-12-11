import { cx } from "@/utils/classNames";
import { Icon } from "../../particles/Icon";
import type { IconName } from "../../particles/Icon";
import { Logo } from "../../particles/Logo";

export type NavRailItem = {
  id: string;
  icon: IconName;
  label: string;
  isActive?: boolean;
  isDisabled?: boolean;
  onSelect: () => void;
};

export type NavRailProps = {
  label: string;
  items: NavRailItem[];
  footerItems: NavRailItem[];
};

type NavRailButtonProps = {
  item: NavRailItem;
};

function NavRailButton({ item }: NavRailButtonProps) {
  const isActive = item.isActive === true;

  return (
    <button
      type="button"
      aria-label={item.label}
      title={item.label}
      aria-current={isActive ? "page" : undefined}
      disabled={item.isDisabled}
      onClick={item.onSelect}
      className={cx(
        "relative flex size-11 items-center justify-center rounded-[14px] border-0 bg-transparent enabled:hover:bg-hover enabled:hover:text-fg disabled:opacity-40",
        isActive ? "text-accent-strong drop-shadow-glow" : "text-dim",
      )}
    >
      {isActive && (
        <span className="absolute top-2.5 -left-2.5 h-6 w-[3px] rounded-[2px] bg-accent-strong" />
      )}
      <Icon name={item.icon} size="lg" strokeWidth={1.6} />
    </button>
  );
}

export function NavRail({ label, items, footerItems }: NavRailProps) {
  return (
    <nav
      aria-label={label}
      className="flex w-16 shrink-0 flex-col items-center gap-2.5 border-r border-line bg-panel py-3.5"
    >
      <span className="flex h-10 items-center">
        <Logo size={26} />
      </span>
      <div className="flex flex-col items-center gap-1.5">
        {items.map((item) => (
          <NavRailButton key={item.id} item={item} />
        ))}
      </div>
      <div className="flex-1" />
      <div className="flex flex-col items-center gap-1.5">
        {footerItems.map((item) => (
          <NavRailButton key={item.id} item={item} />
        ))}
      </div>
    </nav>
  );
}
