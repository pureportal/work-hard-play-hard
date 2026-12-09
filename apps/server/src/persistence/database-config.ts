import { fileURLToPath } from "node:url";
import { Migrator } from "@mikro-orm/migrations";
import { defineConfig, type Options } from "@mikro-orm/postgresql";
import { databaseEntities } from "./entities/index.js";

export interface PostgreSqlEnvironment {
  POSTGRES_DB_NAME?: string;
  POSTGRES_DB_HOST?: string;
  POSTGRES_DB_PORT?: string;
  POSTGRES_DB_USERNAME?: string;
  POSTGRES_DB_PASSWORD?: string;
}

export interface PostgreSqlConnection {
  database: string;
  host: string;
  port: number;
  user: string;
  password: string;
}

export function readPostgreSqlConnection(environment: PostgreSqlEnvironment = process.env): PostgreSqlConnection {
  const port = Number(environment.POSTGRES_DB_PORT ?? "5432");
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("POSTGRES_DB_PORT_INVALID");
  }
  return {
    database: environment.POSTGRES_DB_NAME ?? "workHardPlayHard",
    host: environment.POSTGRES_DB_HOST ?? "10.10.0.1",
    port,
    user: environment.POSTGRES_DB_USERNAME ?? "postgres",
    password: environment.POSTGRES_DB_PASSWORD ?? "postgres",
  };
}

export function createDatabaseConfig(environment: PostgreSqlEnvironment = process.env): Options {
  const connection = readPostgreSqlConnection(environment);
  return defineConfig({
    dbName: connection.database,
    host: connection.host,
    port: connection.port,
    user: connection.user,
    password: connection.password,
    entities: databaseEntities,
    extensions: [Migrator],
    migrations: {
      path: fileURLToPath(new URL("./migrations", import.meta.url)),
      pathTs: fileURLToPath(new URL("../migrations", import.meta.url)),
      transactional: true,
      allOrNothing: true,
    },
  });
}
