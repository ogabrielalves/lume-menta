import { describe, expect, it } from "vitest";
import { formatBytes, formatConnectionAddress, formatTimeAgo } from "./format";
import { createTranslator } from "./translate";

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

describe("formatBytes", () => {
  it("formats sizes like the design", () => {
    expect(formatBytes(4.8 * 1024 * 1024)).toBe("4.8 MB");
    expect(formatBytes(96 * 1024 * 1024)).toBe("96 MB");
    expect(formatBytes(1.4 * 1024 ** 3)).toBe("1.4 GB");
    expect(formatBytes(14 * 1024 ** 3)).toBe("14 GB");
    expect(formatBytes(512)).toBe("512 B");
  });

  it("returns a dash when unknown", () => {
    expect(formatBytes(null)).toBe("—");
  });
});

describe("formatTimeAgo in English", () => {
  it("describes elapsed time with English units", () => {
    const t = createTranslator("en");

    expect(formatTimeAgo(null, NOW_IN_MS, t)).toBe("never");
    expect(formatTimeAgo(NOW_IN_SECONDS - 60, NOW_IN_MS, t)).toBe("1 minute ago");
    expect(formatTimeAgo(NOW_IN_SECONDS - 2 * 86400, NOW_IN_MS, t)).toBe("2 days ago");
  });
});
