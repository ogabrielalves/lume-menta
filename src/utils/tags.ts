import { translateDefault } from "./translate";
import type { Translate } from "./translate";

const PRODUCTION_TAGS = ["produção", "producao", "production"];
const DEVELOPMENT_TAGS = ["desenvolvimento", "development"];

export function getPresetTags(t: Translate = translateDefault): string[] {
  return [t("tag.production"), t("tag.development")];
}

export type TagTone = "danger" | "sky" | "neutral";

export function normalizeTag(tag: string): string {
  return tag.trim().replace(/\s+/g, " ");
}

export function addTag(tags: string[], tag: string): string[] {
  const normalized = normalizeTag(tag);
  const isEmpty = normalized.length === 0;
  const isDuplicate = tags.some((item) => item.toLowerCase() === normalized.toLowerCase());

  if (isEmpty || isDuplicate) return tags;

  return [...tags, normalized];
}

export function removeTag(tags: string[], tag: string): string[] {
  return tags.filter((item) => item !== tag);
}

export function getTagTone(tag: string): TagTone {
  const normalized = tag.toLowerCase();

  const isProduction = PRODUCTION_TAGS.includes(normalized);
  const isDevelopment = DEVELOPMENT_TAGS.includes(normalized);

  if (isProduction) return "danger";
  if (isDevelopment) return "sky";

  return "neutral";
}
