import { describe, expect, it } from "vitest";
import { parseConnectionUrl } from "./connectionUrl";

describe("parseConnectionUrl", () => {
  it("parses every part of the url", () => {
    const parsed = parseConnectionUrl(
      "postgres://ana:p%40ss@db.example.com:6543/shop?sslmode=require",
    );

    expect(parsed).toEqual({
      host: "db.example.com",
      port: 6543,
      user: "ana",
      password: "p@ss",
      database: "shop",
      isSslEnabled: true,
      shouldRejectUnauthorized: false,
    });
  });

  it("uses the default port and verifies certificates for verify-full", () => {
    const parsed = parseConnectionUrl("postgresql://u:p@host/db?sslmode=verify-full");

    expect(parsed.port).toBe(5432);
    expect(parsed.shouldRejectUnauthorized).toBe(true);
  });

  it("rejects invalid and non-postgres urls", () => {
    expect(() => parseConnectionUrl("isso nao e url")).toThrow("URL inválida");
    expect(() => parseConnectionUrl("mysql://u:p@host/db")).toThrow("postgres://");
  });
});
