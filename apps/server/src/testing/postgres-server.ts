import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { agentAccessMigrations, CONNECTED_APP_ALERTS_SQL, identityMigrations, MEMBER_ACCOUNTS_SQL, operatorMigrations, toolCallAlertMigrations } from "../identity/schema.js";

const TEMPLATE_DATABASE = "northstar_template";
const PASSWORD = "test";
const require = createRequire(import.meta.url);
let directory: string | null = null;

function run(tool: string, args: string[]): void {
  const packageName = `@embedded-postgres/${process.platform === "win32" ? "windows" : process.platform}-${process.arch}`;
  const binaries = join(dirname(require.resolve(packageName, { paths: [require.resolve("embedded-postgres")] })), "..", "native", "bin");
  execFileSync(join(binaries, process.platform === "win32" ? `${tool}.exe` : tool), args, { stdio: "ignore" });
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

async function waitUntilReady(url: string): Promise<void> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const client = new pg.Client({ connectionString: url });
    try {
      await client.connect();
      await client.end();
      return;
    } catch {
      await client.end().catch(() => undefined);
      await sleep(250);
    }
  }
  throw new Error("PostgreSQL did not become ready");
}

export function workerDatabase(poolId: string | undefined): string {
  if (!poolId) throw new Error("Tests must run in a Vitest worker");
  return `northstar_test_${poolId}`;
}

export async function setup(project: TestProject): Promise<void> {
  directory = mkdtempSync(join(tmpdir(), "northstar-test-pg-"));
  const data = join(directory, "data");
  const passwordFile = join(directory, "password");
  writeFileSync(passwordFile, PASSWORD);
  const port = await freePort();
  run("initdb", ["-D", data, "-U", "postgres", "--auth=password", `--pwfile=${passwordFile}`, "-E", "UTF8", "--no-sync"]);
  const options = `-p ${port} -c listen_addresses=127.0.0.1 -c fsync=off -c synchronous_commit=off -c full_page_writes=off`;
  run("pg_ctl", ["-D", data, "-o", options, "-l", join(directory, "postgres.log"), "-w", "start"]);
  const adminUrl = `postgres://postgres:${PASSWORD}@127.0.0.1:${port}/postgres`;
  await waitUntilReady(adminUrl);
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`create database ${TEMPLATE_DATABASE}`);
  const template = new URL(adminUrl);
  template.pathname = `/${TEMPLATE_DATABASE}`;
  const client = new pg.Client({ connectionString: template.href });
  await client.connect();
  try {
    for (const migration of identityMigrations) await client.query(migration.sql);
    await client.query(MEMBER_ACCOUNTS_SQL);
    for (const migration of agentAccessMigrations) await client.query(migration.sql);
    await client.query(CONNECTED_APP_ALERTS_SQL);
    for (const migration of toolCallAlertMigrations) await client.query(migration.sql);
    for (const migration of operatorMigrations) await client.query(migration.sql);
  } finally {
    await client.end();
  }
  try {
    for (let worker = 1; worker <= project.config.maxWorkers; worker += 1) {
      await admin.query(`create database ${workerDatabase(String(worker))} template ${TEMPLATE_DATABASE}`);
    }
  } finally {
    await admin.end();
  }
  process.env.NORTHSTAR_TEST_POSTGRES_URL = adminUrl;
}

export async function teardown(): Promise<void> {
  if (!directory) return;
  try {
    run("pg_ctl", ["-D", join(directory, "data"), "-m", "fast", "-w", "stop"]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}
