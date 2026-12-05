import { create } from "zustand";
import type { SavedConnection } from "@/types/generated/SavedConnection";

export type Session = {
  id: string;
  connection: SavedConnection;
};

type SessionState = {
  session: Session | null;
  startSession: (session: Session) => void;
  endSession: () => void;
};

export const useSessionStore = create<SessionState>()((set) => ({
  session: null,
  startSession: (session) => set({ session }),
  endSession: () => set({ session: null }),
}));
