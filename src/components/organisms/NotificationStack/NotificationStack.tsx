import { NotificationCard } from "../../molecules/NotificationCard";
import type { NotificationCardProps } from "../../molecules/NotificationCard";

export type NotificationStackItem = Omit<NotificationCardProps, "onDismiss"> & { id: number };

export type NotificationStackProps = {
  items: NotificationStackItem[];
  onDismiss: (id: number) => void;
};

export function NotificationStack({ items, onDismiss }: NotificationStackProps) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-[18px] bottom-[18px] z-60 flex w-[min(25rem,calc(100%-2.5rem))] flex-col items-stretch"
    >
      {items.map(({ id, ...card }) => (
        <div key={id} className="pointer-events-auto">
          <NotificationCard {...card} onDismiss={() => onDismiss(id)} />
        </div>
      ))}
    </div>
  );
}
