import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import { translateDefault } from "./translate";
import type { Translate } from "./translate";
import { getEngineInfo } from "./engines";
import type { DatabaseEngine } from "./engines";

const ENGINE_BY_PROTOCOL: Record<string, DatabaseEngine> = {
  "postgres:": "postgresql",
  "postgresql:": "postgresql",
  "mysql:": "mysql",
  "cassandra:": "cassandra",
  "mongodb:": "mongodb",
};

const SECURE_MODES = ["require", "required", "verify-ca", "verify-full", "verify-identity"];
const VERIFYING_MODES = ["verify-ca", "verify-full", "verify-identity"];

function readSslMode(url: URL): string {
  const raw = url.searchParams.get("sslmode") ?? url.searchParams.get("ssl-mode") ?? "";

  return raw.toLowerCase().replace(/_/g, "-");
}

export function parseConnectionUrl(
  rawUrl: string,
  t: Translate = translateDefault,
): Partial<ConnectionParams> {
  let url: URL;

  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error(t("connectionUrl.invalid"));
  }

  const engine = ENGINE_BY_PROTOCOL[url.protocol];

  if (!engine) {
    throw new Error(t("connectionUrl.unsupported"));
  }

  const sslMode = readSslMode(url);

  return {
    engine,
    host: decodeURIComponent(url.hostname),
    port: url.port ? Number(url.port) : getEngineInfo(engine).defaultPort,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    isSslEnabled: SECURE_MODES.includes(sslMode),
    shouldRejectUnauthorized: VERIFYING_MODES.includes(sslMode),
  };
}
