import { getVersion } from "@tauri-apps/api/app";

export async function getAppVersion(): Promise<string> {
  try {
    return await getVersion();
  } catch {
    return "";
  }
}
