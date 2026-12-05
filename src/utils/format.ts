import type { SavedConnection } from "@/types/generated/SavedConnection";

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;
const SECONDS_PER_MONTH = SECONDS_PER_DAY * 30;
const SECONDS_PER_YEAR = SECONDS_PER_DAY * 365;

function pluralize(amount: number, singular: string, plural: string): string {
  const unit = amount === 1 ? singular : plural;
  return `há ${amount} ${unit}`;
}

export function formatTimeAgo(timestampInSeconds: number | null, nowInMs = Date.now()): string {
  const hasNeverBeenUsed = timestampInSeconds === null;

  if (hasNeverBeenUsed) {
    return "nunca";
  }

  const elapsed = Math.max(0, nowInMs / 1000 - timestampInSeconds);

  if (elapsed < SECONDS_PER_MINUTE) return "agora há pouco";
  if (elapsed < SECONDS_PER_HOUR) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_MINUTE), "minuto", "minutos");
  }
  if (elapsed < SECONDS_PER_DAY) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_HOUR), "hora", "horas");
  }
  if (elapsed < SECONDS_PER_MONTH) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_DAY), "dia", "dias");
  }
  if (elapsed < SECONDS_PER_YEAR) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_MONTH), "mês", "meses");
  }
  return pluralize(Math.floor(elapsed / SECONDS_PER_YEAR), "ano", "anos");
}

export function formatConnectionAddress(
  connection: Pick<SavedConnection, "host" | "port" | "database">,
): string {
  const hasDatabase = connection.database.length > 0;
  const databaseSuffix = hasDatabase ? `/${connection.database}` : "";
  return `${connection.host}:${connection.port}${databaseSuffix}`;
}

const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number | null): string {
  const isUnknown = bytes === null;

  if (isUnknown) return "—";

  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const shouldKeepDecimal = value < 10 && unitIndex > 0;
  const text = shouldKeepDecimal ? value.toFixed(1) : String(Math.round(value));

  return `${text} ${BYTE_UNITS[unitIndex]}`;
}
