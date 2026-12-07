import type { MessageKey } from "@/locales";
import type { SavedConnection } from "@/types/generated/SavedConnection";
import { translateDefault } from "./translate";
import type { Translate } from "./translate";

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const SECONDS_PER_DAY = 86400;
const SECONDS_PER_MONTH = SECONDS_PER_DAY * 30;
const SECONDS_PER_YEAR = SECONDS_PER_DAY * 365;

type TimeUnit = "minute" | "hour" | "day" | "month" | "year";

const TIME_AGO_KEYS: Record<TimeUnit, { one: MessageKey; other: MessageKey }> = {
  minute: { one: "timeAgo.minuteOne", other: "timeAgo.minuteOther" },
  hour: { one: "timeAgo.hourOne", other: "timeAgo.hourOther" },
  day: { one: "timeAgo.dayOne", other: "timeAgo.dayOther" },
  month: { one: "timeAgo.monthOne", other: "timeAgo.monthOther" },
  year: { one: "timeAgo.yearOne", other: "timeAgo.yearOther" },
};

function pluralize(amount: number, unit: TimeUnit, t: Translate): string {
  const isSingular = amount === 1;
  const keys = TIME_AGO_KEYS[unit];

  return t(isSingular ? keys.one : keys.other, { count: amount });
}

export function formatTimeAgo(
  timestampInSeconds: number | null,
  nowInMs = Date.now(),
  t: Translate = translateDefault,
): string {
  const hasNeverBeenUsed = timestampInSeconds === null;

  if (hasNeverBeenUsed) {
    return t("timeAgo.never");
  }

  const elapsed = Math.max(0, nowInMs / 1000 - timestampInSeconds);

  if (elapsed < SECONDS_PER_MINUTE) return t("timeAgo.justNow");
  if (elapsed < SECONDS_PER_HOUR) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_MINUTE), "minute", t);
  }
  if (elapsed < SECONDS_PER_DAY) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_HOUR), "hour", t);
  }
  if (elapsed < SECONDS_PER_MONTH) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_DAY), "day", t);
  }
  if (elapsed < SECONDS_PER_YEAR) {
    return pluralize(Math.floor(elapsed / SECONDS_PER_MONTH), "month", t);
  }
  return pluralize(Math.floor(elapsed / SECONDS_PER_YEAR), "year", t);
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
