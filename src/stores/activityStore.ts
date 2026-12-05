import { create } from "zustand";
import type { ActivityEvent } from "@/utils/activity";

const STORAGE_KEY = "lume-menta-activity";
const MAX_EVENTS = 300;

function readStoredEvents(): ActivityEvent[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = stored ? JSON.parse(stored) : [];

    return Array.isArray(parsed) ? (parsed as ActivityEvent[]) : [];
  } catch {
    return [];
  }
}

type ActivityInput = Omit<ActivityEvent, "id" | "at">;

type ActivityState = {
  events: ActivityEvent[];
  record: (input: ActivityInput) => void;
};

export const useActivityStore = create<ActivityState>()((set, get) => ({
  events: readStoredEvents(),

  record: (input) => {
    const created: ActivityEvent = { ...input, id: crypto.randomUUID(), at: Date.now() };
    const events = [created, ...get().events].slice(0, MAX_EVENTS);

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    } catch {
      return set({ events });
    }

    set({ events });
  },
}));
