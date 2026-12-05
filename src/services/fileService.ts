import { open } from "@tauri-apps/plugin-dialog";

export async function pickFile(title: string): Promise<string | null> {
  const selected = await open({ title, multiple: false, directory: false });

  return typeof selected === "string" ? selected : null;
}
