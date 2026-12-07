import cassandraUrl from "@/assets/databases/cassandra.svg";
import mongodbUrl from "@/assets/databases/mongodb.svg";
import mysqlUrl from "@/assets/databases/mysql.svg";
import postgresUrl from "@/assets/databases/postgres.svg";
import redisUrl from "@/assets/databases/redis.svg";
import sqliteUrl from "@/assets/databases/sqlite.svg";
import sqlserverUrl from "@/assets/databases/sqlserver.svg";

import { isDatabaseEngine } from "@/utils/engines";
import type { DatabaseEngine } from "@/utils/engines";

export type DatabaseIconProps = {
  engine: DatabaseEngine;
  size: number;
};

const ICON_URLS: Record<DatabaseEngine, string> = {
  mongodb: mongodbUrl,
  redis: redisUrl,
  mysql: mysqlUrl,
  postgresql: postgresUrl,
  sqlserver: sqlserverUrl,
  sqlite: sqliteUrl,
  cassandra: cassandraUrl,
};

export function DatabaseIcon({ engine, size }: DatabaseIconProps) {
  const isKnown = isDatabaseEngine(engine);

  if (!isKnown) return null;

  return (
    <img src={ICON_URLS[engine]} alt="" width={size} height={size} className="block shrink-0" />
  );
}
