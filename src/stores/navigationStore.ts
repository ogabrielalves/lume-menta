import { create } from "zustand";
import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import type { DatabaseEngine } from "@/utils/engines";

export type Page =
  | { name: "connections" }
  | { name: "connectionType" }
  | {
      name: "connectionForm";
      engine: DatabaseEngine;
      editing: SavedConnection | null;
      prefill: Partial<ConnectionParams> | null;
    }
  | { name: "workspace" };

type NavigationState = {
  page: Page;
  goTo: (page: Page) => void;
};

export const useNavigationStore = create<NavigationState>()((set) => ({
  page: { name: "connections" },
  goTo: (page) => set({ page }),
}));
