import { DEFAULT_LOCALE, MESSAGES } from "@/locales";
import type { Locale, MessageKey } from "@/locales";

export type TranslationParams = Record<string, string | number>;
export type Translate = (key: MessageKey, params?: TranslationParams) => string;

const PLACEHOLDER_PATTERN = /\{(\w+)\}/g;

export function interpolate(template: string, params: TranslationParams = {}): string {
  return template.replace(PLACEHOLDER_PATTERN, (placeholder, name: string) => {
    const hasParam = name in params;

    return hasParam ? String(params[name]) : placeholder;
  });
}

export function translate(locale: Locale, key: MessageKey, params?: TranslationParams): string {
  return interpolate(MESSAGES[locale][key], params);
}

export function createTranslator(locale: Locale): Translate {
  return (key, params) => translate(locale, key, params);
}

export const translateDefault = createTranslator(DEFAULT_LOCALE);
