import { en } from "./en";
import { ptBR } from "./ptBR";
import type { MessageKey } from "./ptBR";

export type { MessageKey } from "./ptBR";

export type Locale = "pt-BR" | "en";

export const DEFAULT_LOCALE: Locale = "pt-BR";

export const LOCALES: { id: Locale; label: string; region: string }[] = [
  { id: "pt-BR", label: "Português", region: "Brasil" },
  { id: "en", label: "English", region: "United States" },
];

export const MESSAGES: Record<Locale, Record<MessageKey, string>> = {
  "pt-BR": ptBR,
  en,
};

export function isLocale(value: string | null): value is Locale {
  return LOCALES.some((item) => item.id === value);
}
