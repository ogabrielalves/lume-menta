import type { ConnectionParams } from "@/types/generated/ConnectionParams";
import { DEFAULT_POSTGRES_PORT } from "./constants";

const SECURE_MODES = ["require", "verify-ca", "verify-full"];
const VERIFYING_MODES = ["verify-ca", "verify-full"];

export function parseConnectionUrl(rawUrl: string): Partial<ConnectionParams> {
  let url: URL;

  try {
    url = new URL(rawUrl.trim());
  } catch {
    throw new Error("URL inválida. Exemplo: postgres://usuario:senha@host:5432/banco");
  }

  const isPostgresUrl = /^postgres(ql)?:$/.test(url.protocol);

  if (!isPostgresUrl) {
    throw new Error("A URL precisa começar com postgres:// ou postgresql://");
  }

  const sslMode = url.searchParams.get("sslmode") ?? "";

  return {
    host: decodeURIComponent(url.hostname),
    port: url.port ? Number(url.port) : DEFAULT_POSTGRES_PORT,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    isSslEnabled: SECURE_MODES.includes(sslMode),
    shouldRejectUnauthorized: VERIFYING_MODES.includes(sslMode),
  };
}
