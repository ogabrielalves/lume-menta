import type { ConnectedSession } from "@/types/generated/ConnectedSession";
import type { ConnectionSecrets } from "@/types/generated/ConnectionSecrets";
import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { invokeCommand } from "./tauri";

export function listConnections(): Promise<SavedConnection[]> {
  return invokeCommand("list_connections");
}

export function saveConnection(
  connection: SavedConnection,
  password: string | null,
  sshSecret: string | null,
): Promise<void> {
  return invokeCommand("save_connection", { connection, password, sshSecret });
}

export function getConnectionSecrets(id: string): Promise<ConnectionSecrets> {
  return invokeCommand("get_connection_secrets", { id });
}

export function deleteConnection(id: string): Promise<void> {
  return invokeCommand("delete_connection", { id });
}

export function testConnection(
  params: ConnectionParams,
  savedConnectionId: string | null,
): Promise<string> {
  return invokeCommand("test_connection", { params, savedConnectionId });
}

export function openConnection(
  params: ConnectionParams,
  savedConnectionId: string | null,
): Promise<string> {
  return invokeCommand("open_connection", { params, savedConnectionId });
}

export function openSavedConnection(id: string): Promise<ConnectedSession> {
  return invokeCommand("open_saved_connection", { id });
}

export function selectDatabase(sessionId: string, database: string): Promise<void> {
  return invokeCommand("select_database", { sessionId, database });
}

export function closeConnection(sessionId: string): Promise<void> {
  return invokeCommand("close_connection", { sessionId });
}
