import { describe, expect, it } from "vitest";
import { parseConnectionUrl } from "./connectionUrl";

describe("parseConnectionUrl", () => {
  it("parses every part of the url", () => {
    const parsed = parseConnectionUrl(
      "postgres://ana:p%40ss@db.example.com:6543/shop?sslmode=require",
    );

    expect(parsed).toEqual({
      engine: "postgresql",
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

  it("parses mysql urls with the mysql engine and port", () => {
    const parsed = parseConnectionUrl("mysql://root:s3cret@127.0.0.1/lumedb");

    expect(parsed).toMatchObject({
      engine: "mysql",
      host: "127.0.0.1",
      port: 3306,
      user: "root",
      password: "s3cret",
      database: "lumedb",
      isSslEnabled: false,
    });
  });

  it("reads mysql ssl-mode values", () => {
    const required = parseConnectionUrl("mysql://u:p@host/db?ssl-mode=REQUIRED");
    const verified = parseConnectionUrl("mysql://u:p@host/db?ssl-mode=VERIFY_IDENTITY");

    expect(required).toMatchObject({ isSslEnabled: true, shouldRejectUnauthorized: false });
    expect(verified).toMatchObject({ isSslEnabled: true, shouldRejectUnauthorized: true });
  });

  it("rejects invalid and unsupported urls", () => {
    expect(() => parseConnectionUrl("isso nao e url")).toThrow("URL inválida");
    expect(() => parseConnectionUrl("oracle://u:p@host/db")).toThrow("mysql://");
  });
});

describe("mongodb urls", () => {
  it("parses mongodb urls with the default port", () => {
    const parsed = parseConnectionUrl("mongodb://admin:s3cret@localhost/shop");

    expect(parsed).toMatchObject({
      engine: "mongodb",
      host: "localhost",
      port: 27017,
      user: "admin",
      password: "s3cret",
      database: "shop",
    });
  });
});
