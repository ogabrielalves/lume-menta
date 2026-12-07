export type DatabaseEngine = "mongodb" | "redis" | "mysql" | "postgresql" | "sqlserver" | "sqlite";

export type EngineInfo = {
  engine: DatabaseEngine;
  name: string;
  defaultPort: number;
  userPlaceholder: string;
  isFileBased: boolean;
  category: string;
  driver: string;
};

export const ENGINES: EngineInfo[] = [
  {
    engine: "mongodb",
    name: "MongoDB",
    defaultPort: 27017,
    userPlaceholder: "admin",
    isFileBased: false,
    category: "Documentos",
    driver: "mongodb",
  },
  {
    engine: "redis",
    name: "Redis",
    defaultPort: 6379,
    userPlaceholder: "default",
    isFileBased: false,
    category: "Chave-valor",
    driver: "redis",
  },
  {
    engine: "mysql",
    name: "MySQL",
    defaultPort: 3306,
    userPlaceholder: "root",
    isFileBased: false,
    category: "Relacional",
    driver: "sqlx",
  },
  {
    engine: "postgresql",
    name: "Postgres",
    defaultPort: 5432,
    userPlaceholder: "postgres",
    isFileBased: false,
    category: "Relacional",
    driver: "sqlx",
  },
  {
    engine: "sqlserver",
    name: "SQL Server",
    defaultPort: 1433,
    userPlaceholder: "sa",
    isFileBased: false,
    category: "Relacional",
    driver: "tiberius",
  },
  {
    engine: "sqlite",
    name: "SQLite",
    defaultPort: 0,
    userPlaceholder: "",
    isFileBased: true,
    category: "Relacional · arquivo",
    driver: "sqlx",
  },
];

export const DEFAULT_ENGINE: DatabaseEngine = "postgresql";
export const DEFAULT_SSH_PORT = 22;

const AVAILABLE_ENGINES: DatabaseEngine[] = ["postgresql", "mysql"];

export function isEngineAvailable(engine: DatabaseEngine): boolean {
  return AVAILABLE_ENGINES.includes(engine);
}

export function isDatabaseEngine(value: string): value is DatabaseEngine {
  return ENGINES.some((item) => item.engine === value);
}

export function getEngineInfo(engine: string): EngineInfo {
  const fallback = ENGINES.find((item) => item.engine === DEFAULT_ENGINE) as EngineInfo;

  return ENGINES.find((item) => item.engine === engine) ?? fallback;
}
