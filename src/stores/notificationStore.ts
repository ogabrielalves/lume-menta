import { create } from "zustand";
import type { NotificationInput, NotificationItem, NotificationKind } from "@/types/notification";

const MAX_VISIBLE_NOTIFICATIONS = 4;
const LEAVE_ANIMATION_IN_MS = 340;

const DEFAULT_DURATIONS_IN_MS: Record<NotificationKind, number> = {
  success: 4000,
  error: 0,
  warning: 6000,
  info: 6000,
  neutral: 2500,
  loading: 0,
};

type NotificationState = {
  items: NotificationItem[];
  notify: (input: NotificationInput) => number;
  update: (id: number, input: NotificationInput) => void;
  dismiss: (id: number) => void;
};

const timers = new Map<number, ReturnType<typeof setTimeout>>();
let lastId = 0;

function clearTimer(id: number) {
  const timer = timers.get(id);

  if (timer !== undefined) clearTimeout(timer);

  timers.delete(id);
}

function resolveDuration(input: NotificationInput): number {
  return input.durationMs ?? DEFAULT_DURATIONS_IN_MS[input.kind];
}

export const useNotificationStore = create<NotificationState>()((set, get) => {
  function scheduleDismiss(id: number, durationMs: number) {
    clearTimer(id);

    const isPersistent = durationMs === 0;

    if (isPersistent) return;

    timers.set(
      id,
      setTimeout(() => get().dismiss(id), durationMs),
    );
  }

  return {
    items: [],

    notify: (input) => {
      lastId += 1;
      const id = lastId;
      const durationMs = resolveDuration(input);
      const created: NotificationItem = { ...input, id, isLeaving: false, durationMs };
      const next = [...get().items, created];
      const overflow = next.slice(0, Math.max(0, next.length - MAX_VISIBLE_NOTIFICATIONS));

      overflow.forEach((item) => clearTimer(item.id));
      set({ items: next.slice(-MAX_VISIBLE_NOTIFICATIONS) });
      scheduleDismiss(id, durationMs);

      return id;
    },

    update: (id, input) => {
      const durationMs = resolveDuration(input);
      const exists = get().items.some((item) => item.id === id && !item.isLeaving);

      if (!exists) return;

      set({
        items: get().items.map((item) =>
          item.id === id ? { ...input, id, isLeaving: false, durationMs } : item,
        ),
      });
      scheduleDismiss(id, durationMs);
    },

    dismiss: (id) => {
      const canDismiss = get().items.some((item) => item.id === id && !item.isLeaving);

      if (!canDismiss) return;

      clearTimer(id);
      set({
        items: get().items.map((item) => (item.id === id ? { ...item, isLeaving: true } : item)),
      });
      setTimeout(() => {
        set({ items: get().items.filter((item) => item.id !== id) });
      }, LEAVE_ANIMATION_IN_MS);
    },
  };
});
