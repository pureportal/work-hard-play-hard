import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { MikroORM } from "@mikro-orm/postgresql";
import type { ChatMessage } from "@workhard/shared";
import pg from "pg";
import { createDatabaseConfig, readPostgreSqlConnection } from "../persistence/database-config.js";
import { persistSimulatedWorkplace } from "../seeding/persist-workplace.js";
import { createSimulatedWorkplace, createWorkplaceAccounts } from "../seeding/workplace.js";

const SERVER = fileURLToPath(new URL("../../dist/index.js", import.meta.url));
const READY_ATTEMPTS = 480;
const START_ATTEMPTS = 3;
const OUTPUT_TAIL_LENGTH = 4000;

class EarlyExitError extends Error {}

export const SEEDED_LOGIN = { login: "rowan@alder.example.test", password: "password" };

export async function withAdminConnection(work: (client: pg.Client) => Promise<void>): Promise<void> {
  const client = new pg.Client({ ...readPostgreSqlConnection(), database: "postgres" });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
}

export async function createSeededDatabase(name: string, messages: ChatMessage[] = []): Promise<void> {
  await withAdminConnection(async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${name}`);
  });
  const config = createDatabaseConfig({ ...process.env, POSTGRES_DB_NAME: name });
  const orm = await MikroORM.init({ ...config, migrations: { ...config.migrations, snapshot: false } });
  try {
    await orm.migrator.up();
    const workspace = createSimulatedWorkplace();
    workspace.store.messages.push(...messages);
    const { accounts } = await createWorkplaceAccounts(workspace);
    await persistSimulatedWorkplace(orm, workspace, accounts);
  } finally {
    await orm.close(true);
  }
}

export async function copyDatabase(template: string, name: string): Promise<void> {
  await withAdminConnection(async (client) => {
    await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    await client.query(`CREATE DATABASE ${name} TEMPLATE ${template}`);
  });
}

export interface SeededServerOptions {
  port: number;
  database: string;
  clientUrl: string;
}

export async function startSeededServer(options: SeededServerOptions): Promise<ChildProcess> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await startServerOnce(options);
    } catch (error) {
      if (!(error instanceof EarlyExitError) || attempt === START_ATTEMPTS) throw error;
      process.stderr.write(`${error.message} while starting; starting it again\n`);
    }
  }
}

async function startServerOnce({ port, database, clientUrl }: SeededServerOptions): Promise<ChildProcess> {
  const server = spawn(process.execPath, [SERVER], {
    env: {
      ...process.env,
      HOST: "127.0.0.1",
      PORT: String(port),
      CLIENT_URL: clientUrl,
      AUTH_SECRET: "northstar-test-secret-with-at-least-32-bytes",
      GITHUB_TOKEN_KEY: Buffer.alloc(32, 7).toString("base64"),
      PASSWORD_BREACH_CHECK: "off",
      NORTHSTAR_LAN_DISCOVERY: "off",
      POSTGRES_DB_NAME: database,
    },
    stdio: ["ignore", "pipe", "inherit"],
  });
  let output = "";
  server.stdout.setEncoding("utf8");
  server.stdout.on("data", (chunk: string) => {
    output = (output + chunk).slice(-OUTPUT_TAIL_LENGTH);
  });
  const health = `http://127.0.0.1:${port}/v1/health/ready`;
  for (let attempt = 0; attempt < READY_ATTEMPTS; attempt += 1) {
    if (server.exitCode !== null) throw new EarlyExitError(`Northstar exited with ${server.exitCode}: ${output.trim()}`);
    const ready = await fetch(health).then((response) => response.ok, () => false);
    if (ready) return server;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  await stopServer(server);
  throw new Error("Northstar did not become ready");
}

export async function stopServer(server: ChildProcess): Promise<void> {
  if (server.exitCode !== null || server.signalCode !== null) return;
  const exited = once(server, "exit");
  server.kill();
  await exited;
}
