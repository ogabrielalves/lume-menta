import { describe, expect, it } from "vitest";
import { formatConnectionAddress, formatTimeAgo } from "./format";

const NOW_IN_MS = 1_700_000_000_000;
const NOW_IN_SECONDS = NOW_IN_MS / 1000;

describe("formatTimeAgo", () => {
  it("returns never when there is no timestamp", () => {
    expect(formatTimeAgo(null, NOW_IN_MS)).toBe("nunca");
  });

  it("handles recent, minutes, hours and days", () => {
    expect(formatTimeAgo(NOW_IN_SECONDS - 10, NOW_IN_MS)).toBe("agora há pouco");
    expect(formatTimeAgo(NOW_IN_SECONDS - 60, NOW_IN_MS)).toBe("há 1 minuto");
    expect(formatTimeAgo(NOW_IN_SECONDS - 5 * 3600, NOW_IN_MS)).toBe("há 5 horas");
    expect(formatTimeAgo(NOW_IN_SECONDS - 2 * 86400, NOW_IN_MS)).toBe("há 2 dias");
  });

  it("handles months and years", () => {
    expect(formatTimeAgo(NOW_IN_SECONDS - 40 * 86400, NOW_IN_MS)).toBe("há 1 mês");
    expect(formatTimeAgo(NOW_IN_SECONDS - 800 * 86400, NOW_IN_MS)).toBe("há 2 anos");
  });
});

describe("formatConnectionAddress", () => {
  it("includes the database when present", () => {
    expect(formatConnectionAddress({ host: "db", port: 5432, database: "app" })).toBe(
      "db:5432/app",
    );
  });

  it("omits the database when empty", () => {
    expect(formatConnectionAddress({ host: "db", port: 5432, database: "" })).toBe("db:5432");
  });
});
