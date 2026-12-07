import type { MessageKey } from "@/locales";
import { translateDefault } from "./translate";
import type { Translate } from "./translate";

export type ActivityKind = "connect" | "query" | "apply" | "read";

export type ActivityEvent = {
  id: string;
  at: number;
  kind: ActivityKind;
  connectionId: string;
  connectionName: string;
  subject: string;
  rows: number;
  elapsedMs: number;
};

export type ActivityStats = {
  queriesToday: number;
  queriesChangePercent: number | null;
  rowsLast7Days: number;
  averageLatencyMs: number | null;
};

export type RecentTable = { connectionId: string; connectionName: string; table: string };

const MS_PER_DAY = 86_400_000;
const WEEKDAYS: MessageKey[] = [
  "weekday.sunday",
  "weekday.monday",
  "weekday.tuesday",
  "weekday.wednesday",
  "weekday.thursday",
  "weekday.friday",
  "weekday.saturday",
];

function startOfDay(timestamp: number): number {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);

  return date.getTime();
}

export function computeStats(events: ActivityEvent[], now: number): ActivityStats {
  const todayStart = startOfDay(now);
  const yesterdayStart = todayStart - MS_PER_DAY;
  const weekStart = todayStart - 6 * MS_PER_DAY;

  const queries = events.filter((event) => event.kind === "query");
  const queriesToday = queries.filter((event) => event.at >= todayStart).length;
  const queriesYesterday = queries.filter(
    (event) => event.at >= yesterdayStart && event.at < todayStart,
  ).length;
  const hasYesterday = queriesYesterday > 0;
  const queriesChangePercent = hasYesterday
    ? Math.round(((queriesToday - queriesYesterday) / queriesYesterday) * 100)
    : null;

  const measured = events.filter(
    (event) => (event.kind === "query" || event.kind === "read") && event.at >= weekStart,
  );
  const rowsLast7Days = measured.reduce((total, event) => total + event.rows, 0);
  const hasMeasured = measured.length > 0;
  const averageLatencyMs = hasMeasured
    ? Math.round(measured.reduce((total, event) => total + event.elapsedMs, 0) / measured.length)
    : null;

  return { queriesToday, queriesChangePercent, rowsLast7Days, averageLatencyMs };
}

export function formatCompactNumber(value: number, t: Translate = translateDefault): string {
  const separator = t("number.decimalSeparator");
  const format = (amount: number) => amount.toFixed(1).replace(".0", "").replace(".", separator);

  if (value >= 1_000_000) return t("number.million", { value: format(value / 1_000_000) });
  if (value >= 1_000) return t("number.thousand", { value: format(value / 1_000) });

  return String(value);
}

export function formatEventTime(
  timestamp: number,
  now: number,
  t: Translate = translateDefault,
): string {
  const todayStart = startOfDay(now);
  const isToday = timestamp >= todayStart;
  const isYesterday = !isToday && timestamp >= todayStart - MS_PER_DAY;
  const isThisWeek = timestamp >= todayStart - 6 * MS_PER_DAY;
  const date = new Date(timestamp);

  if (isToday) {
    const hours = String(date.getHours()).padStart(2, "0");
    const minutes = String(date.getMinutes()).padStart(2, "0");

    return `${hours}:${minutes}`;
  }
  if (isYesterday) return t("activity.yesterday");
  if (isThisWeek) return t(WEEKDAYS[date.getDay()]);

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");

  return t("activity.dayMonth", { day, month });
}

export function getGreeting(now: number, t: Translate = translateDefault): string {
  const hour = new Date(now).getHours();

  if (hour < 12) return t("greeting.morning");
  if (hour < 18) return t("greeting.afternoon");

  return t("greeting.evening");
}

export function getRecentTables(events: ActivityEvent[], limit: number): RecentTable[] {
  const seen = new Set<string>();
  const recent: RecentTable[] = [];

  for (const event of events) {
    if (recent.length >= limit) break;

    const key = `${event.connectionId}:${event.subject}`;
    const isRepeated = seen.has(key);
    const isTableRead = event.kind === "read";

    if (isRepeated || !isTableRead) continue;

    seen.add(key);
    recent.push({
      connectionId: event.connectionId,
      connectionName: event.connectionName,
      table: event.subject,
    });
  }

  return recent;
}
