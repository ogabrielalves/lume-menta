import { create } from "zustand";
import type { SavedConnection } from "@/types/generated/SavedConnection";

export type Session = {
  id: string;
  connection: SavedConnection;
};

type SessionState = {
  session: Session | null;
  selectedDatabase: string;
  selectDatabase: (database: string) => void;
  startSession: (session: Session) => void;
  endSession: () => void;
};

export const useSessionStore = create<SessionState>()((set) => ({
  session: null,
  selectedDatabase: "",
  selectDatabase: (selectedDatabase) => set({ selectedDatabase }),
  startSession: (session) => set({ session, selectedDatabase: "" }),
  endSession: () => set({ session: null, selectedDatabase: "" }),
}));
