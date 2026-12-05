export const PRESET_TAGS = ["Produção", "Desenvolvimento"];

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

  if (normalized === "produção" || normalized === "producao") return "danger";
  if (normalized === "desenvolvimento") return "sky";

  return "neutral";
}
