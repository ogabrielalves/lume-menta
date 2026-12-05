import { create } from "zustand";
import * as connectionService from "@/services/connectionService";
import { getErrorMessage } from "@/services/tauri";
import type { SavedConnection } from "@/types/generated/SavedConnection";

type ConnectionState = {
  connections: SavedConnection[];
  isLoading: boolean;
  error: string | null;
  loadConnections: () => Promise<void>;
  saveConnection: (
    connection: SavedConnection,
    password: string | null,
    sshSecret: string | null,
  ) => Promise<void>;
  removeConnection: (id: string) => Promise<void>;
};

export const useConnectionStore = create<ConnectionState>()((set, get) => ({
  connections: [],
  isLoading: true,
  error: null,

  loadConnections: async () => {
    set({ isLoading: true, error: null });

    try {
      const connections = await connectionService.listConnections();
      set({ connections, isLoading: false });
    } catch (error) {
      set({ error: getErrorMessage(error), isLoading: false });
    }
  },

  saveConnection: async (connection, password, sshSecret) => {
    await connectionService.saveConnection(connection, password, sshSecret);
    await get().loadConnections();
  },

  removeConnection: async (id) => {
    await connectionService.deleteConnection(id);
    await get().loadConnections();
  },
}));
