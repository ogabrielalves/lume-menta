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
  isFooter: boolean;
};

function NavRailButton({ item, isFooter }: NavRailButtonProps) {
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
        "relative flex size-10 items-center justify-center rounded-[9px] border enabled:hover:bg-hover enabled:hover:text-fg disabled:opacity-40",
        isActive
          ? "border-line-strong bg-card text-accent-strong"
          : "border-transparent bg-transparent",
        !isActive && (isFooter ? "text-dim" : "text-muted"),
      )}
    >
      {isActive && (
        <span className="absolute top-1/2 -left-[11px] -mt-[9px] h-[18px] w-0.5 rounded-[1px] bg-accent-strong" />
      )}
      <Icon name={item.icon} size="lg" />
    </button>
  );
}

export function NavRail({ label, items, footerItems }: NavRailProps) {
  return (
    <nav
      aria-label={label}
      className="flex w-16 shrink-0 flex-col items-center gap-[22px] border-r border-line bg-panel pt-4 pb-3.5"
    >
      <Logo size={28} />
      <div className="flex flex-col items-center gap-1.5">
        {items.map((item) => (
          <NavRailButton key={item.id} item={item} isFooter={false} />
        ))}
      </div>
      <div className="flex-1" />
      <div className="flex flex-col items-center gap-1.5">
        {footerItems.map((item) => (
          <NavRailButton key={item.id} item={item} isFooter />
        ))}
      </div>
    </nav>
  );
}
