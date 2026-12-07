import type { MessageKey } from "@/locales";

export const DEFAULT_SCHEMA = "public";
export const PAGE_SIZE = 100;

export type ConnectionColor = { label: MessageKey; value: string };

export const CONNECTION_COLORS: ConnectionColor[] = [
  { label: "color.none", value: "#3A3D42" },
  { label: "color.red", value: "#F87171" },
  { label: "color.orange", value: "#FB923C" },
  { label: "color.yellow", value: "#FACC15" },
  { label: "color.green", value: "#34D399" },
  { label: "color.blue", value: "#38BDF8" },
  { label: "color.purple", value: "#A78BFA" },
  { label: "color.pink", value: "#F472B6" },
];

export const DEFAULT_CONNECTION_COLOR = "#34D399";
