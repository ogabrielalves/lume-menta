export const DEFAULT_SCHEMA = "public";
export const DEFAULT_POSTGRES_PORT = 5432;
export const PAGE_SIZE = 100;

export type ConnectionColor = { label: string; value: string };

export const CONNECTION_COLORS: ConnectionColor[] = [
  { label: "Sem cor", value: "#3A3D42" },
  { label: "Vermelho", value: "#F87171" },
  { label: "Laranja", value: "#FB923C" },
  { label: "Amarelo", value: "#FACC15" },
  { label: "Verde", value: "#34D399" },
  { label: "Azul", value: "#38BDF8" },
  { label: "Roxo", value: "#A78BFA" },
  { label: "Rosa", value: "#F472B6" },
];

export const DEFAULT_CONNECTION_COLOR = "#34D399";
