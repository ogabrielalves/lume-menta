import { describe, expect, it } from "vitest";
import { ENGINES, getEngineInfo, isDatabaseEngine } from "./engines";

describe("engines", () => {
  it("knows every engine shown on the type screen", () => {
    expect(ENGINES.map((item) => item.engine)).toEqual([
      "mongodb",
      "redis",
      "mysql",
      "postgresql",
      "sqlserver",
      "sqlite",
      "cassandra",
    ]);
  });

  it("recognizes only known engines", () => {
    expect(isDatabaseEngine("mysql")).toBe(true);
    expect(isDatabaseEngine("oracle")).toBe(false);
  });

  it("returns default ports and falls back to Postgres", () => {
    expect(getEngineInfo("mysql").defaultPort).toBe(3306);
    expect(getEngineInfo("unknown").engine).toBe("postgresql");
    expect(getEngineInfo("sqlite").isFileBased).toBe(true);
  });
});
