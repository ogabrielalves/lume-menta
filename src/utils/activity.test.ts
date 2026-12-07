import { describe, expect, it } from "vitest";
import type { ActivityEvent } from "./activity";
import { createTranslator } from "./translate";
import {
  computeStats,
  formatCompactNumber,
  formatEventTime,
  getGreeting,
  getRecentTables,
} from "./activity";

const NOW = new Date(2026, 11, 5, 15, 30).getTime();
const HOUR = 3_600_000;

function event(overrides: Partial<ActivityEvent>): ActivityEvent {
  return {
    id: "1",
    at: NOW,
    kind: "query",
    connectionId: "c1",
    connectionName: "prod",
    subject: "prod",
    rows: 10,
    elapsedMs: 20,
    ...overrides,
  };
}

describe("computeStats", () => {
  it("counts today's queries and compares with yesterday", () => {
    const events = [
      event({ id: "a" }),
      event({ id: "b" }),
      event({ id: "c" }),
      event({ id: "d", at: NOW - 24 * HOUR }),
      event({ id: "e", at: NOW - 24 * HOUR }),
    ];

    const stats = computeStats(events, NOW);

    expect(stats.queriesToday).toBe(3);
    expect(stats.queriesChangePercent).toBe(50);
  });

  it("sums rows and averages latency over reads and queries", () => {
    const events = [
      event({ id: "a", rows: 100, elapsedMs: 10 }),
      event({ id: "b", kind: "read", rows: 50, elapsedMs: 30 }),
      event({ id: "c", kind: "connect", rows: 999, elapsedMs: 999 }),
    ];

    const stats = computeStats(events, NOW);

    expect(stats.rowsLast7Days).toBe(150);
    expect(stats.averageLatencyMs).toBe(20);
  });

  it("returns empty values without events", () => {
    const stats = computeStats([], NOW);

    expect(stats.queriesToday).toBe(0);
    expect(stats.queriesChangePercent).toBeNull();
    expect(stats.averageLatencyMs).toBeNull();
  });
});

describe("formatCompactNumber", () => {
  it("abbreviates large numbers", () => {
    expect(formatCompactNumber(950)).toBe("950");
    expect(formatCompactNumber(1_200)).toBe("1,2 mil");
    expect(formatCompactNumber(8_400_000)).toBe("8,4 M");
    expect(formatCompactNumber(2_000_000)).toBe("2 M");
  });
});

describe("formatEventTime", () => {
  it("formats today, yesterday and older days", () => {
    expect(formatEventTime(NOW, NOW)).toBe("15:30");
    expect(formatEventTime(NOW - 24 * HOUR, NOW)).toBe("ontem");
    expect(formatEventTime(NOW - 3 * 24 * HOUR, NOW)).toBe("qua.");
    expect(formatEventTime(NOW - 30 * 24 * HOUR, NOW)).toBe("05/11");
  });
});

describe("getGreeting", () => {
  it("changes by time of day", () => {
    expect(getGreeting(new Date(2026, 0, 1, 8).getTime())).toBe("Bom dia.");
    expect(getGreeting(new Date(2026, 0, 1, 14).getTime())).toBe("Boa tarde.");
    expect(getGreeting(new Date(2026, 0, 1, 21).getTime())).toBe("Boa noite.");
  });
});

describe("getRecentTables", () => {
  it("lists distinct tables read, newest first", () => {
    const events = [
      event({ id: "a", kind: "read", subject: "users" }),
      event({ id: "b", kind: "read", subject: "users" }),
      event({ id: "c", kind: "query", subject: "x" }),
      event({ id: "d", kind: "read", subject: "orders" }),
    ];

    expect(getRecentTables(events, 4).map((item) => item.table)).toEqual(["users", "orders"]);
  });
});

describe("activity labels in English", () => {
  it("formats numbers, dates and greetings", () => {
    const t = createTranslator("en");

    expect(formatCompactNumber(1_200, t)).toBe("1.2K");
    expect(formatCompactNumber(8_400_000, t)).toBe("8.4M");
    expect(formatEventTime(NOW - 3 * 24 * HOUR, NOW, t)).toBe("Wed");
    expect(formatEventTime(NOW - 30 * 24 * HOUR, NOW, t)).toBe("11/05");
    expect(getGreeting(new Date(2026, 0, 1, 8).getTime(), t)).toBe("Good morning.");
  });
});
