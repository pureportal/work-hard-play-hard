import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rmdir, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { MikroORM } from "@mikro-orm/postgresql";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { createApplication } from "../src/app.js";
import { createDatabaseConfig, readPostgreSqlConnection } from "../src/persistence/database-config.js";
import { PostgreSqlDatabase } from "../src/persistence/postgresql-database.js";
import { PostgreSqlWorkspaceRepository } from "../src/persistence/postgresql-workspace-repository.js";
import { assertEmptyWorkplaceDatabase, persistSimulatedWorkplace } from "../src/seeding/persist-workplace.js";
import { createSimulatedWorkplace, createWorkplaceAccounts } from "../src/seeding/workplace.js";

describe("simulated workplace persistence", () => {
  it("migrates a fresh database, rolls back failed seeds, restores the world and refuses to overwrite it", async () => {
    const databaseName = `workplace_check_${randomUUID().replaceAll("-", "")}`;
    const admin = await MikroORM.init(createDatabaseConfig({ ...process.env, POSTGRES_DB_NAME: "postgres" }));
    let created = false;
    let orm: MikroORM | undefined;
    const environment = { ...process.env, POSTGRES_DB_NAME: databaseName };
    try {
      await admin.em.getConnection().execute(`create database "${databaseName}"`);
      created = true;
      const config = createDatabaseConfig(environment);
      orm = await MikroORM.init({ ...config, migrations: { ...config.migrations, snapshot: false } });
      await expect(assertEmptyWorkplaceDatabase(orm.em.fork())).resolves.toBeUndefined();
      await orm.migrator.up();
      const workspace = createSimulatedWorkplace();
      const { accounts } = await createWorkplaceAccounts(workspace);
      const invalid = structuredClone(accounts);
      invalid[1]!.email = invalid[0]!.email;
      await expect(persistSimulatedWorkplace(orm, workspace, invalid)).rejects.toThrow();
      expect(await new PostgreSqlWorkspaceRepository(orm).load()).toBeUndefined();
      expect(await orm.em.fork().execute("select count(*)::int as count from users")).toEqual([{ count: 0 }]);
      await persistSimulatedWorkplace(orm, workspace, accounts);
      await expect(assertEmptyWorkplaceDatabase(orm.em.fork())).rejects.toThrow("empty database");
      expect(await new PostgreSqlWorkspaceRepository(orm).load()).toEqual(workspace);
      await expect(persistSimulatedWorkplace(orm, workspace, accounts)).rejects.toThrow("empty database");
      expect(await new PostgreSqlWorkspaceRepository(orm).load()).toEqual(workspace);
      const database = await PostgreSqlDatabase.connect(environment);
      const pool = new pg.Pool(readPostgreSqlConnection(environment));
      const application = await createApplication({ database, clientUrl: "http://localhost:5173",
        identity: { pool, secret: "workplace-seed-test-secret-with-32-bytes", mailer: null, breachCheck: null } });
      try {
        for (const account of accounts) {
          const response = await application.app.inject({ method: "POST", url: "/auth/password/sign-in",
            headers: { origin: "http://localhost:5173", "content-type": "application/json" },
            payload: { email: account.email, password: "password" } });
          expect(response.statusCode).toBe(200);
          const cookie = response.cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
          const bootstrap = (await application.app.inject({ url: "/v1/bootstrap", headers: { cookie } })).json();
          expect(bootstrap.currentUserId).toBe(account.memberId);
          expect(application.store.getMember(account.memberId)?.role).toBe(account.role);
        }
        expect(application.store.getPlayerEconomy("person-rich").coinBalance).toBe(1_000_000);
        expect(application.store.getMembers()).toHaveLength(17);
        expect(application.store.getFloors()).toHaveLength(3);
        expect(application.store.getOrganisation().units).toHaveLength(9);
        expect(application.runtime.serializePlayers()).toHaveLength(17);
        expect(application.store.needsSetup()).toBe(false);
      } finally {
        await application.app.close();
        await pool.end();
      }
    } finally {
      await orm?.close(true);
      if (created) await admin.em.getConnection().execute(`drop database "${databaseName}" with (force)`);
      await admin.close(true);
    }
  }, 60_000);

  it("runs the CLI with explicit arguments and keeps credentials out of its output", async () => {
    const databaseName = `workplace_cli_${randomUUID().replaceAll("-", "")}`;
    const directory = await mkdtemp(join(tmpdir(), "workplace-cli-"));
    const credentialsPath = join(directory, "accounts.json");
    const admin = await MikroORM.init(createDatabaseConfig({ ...process.env, POSTGRES_DB_NAME: "postgres" }));
    let created = false;
    try {
      await admin.em.getConnection().execute(`create database "${databaseName}"`);
      created = true;
      const cli = fileURLToPath(new URL("../src/seeding/cli.ts", import.meta.url));
      const run = () => promisify(execFile)(process.execPath, ["--import", "tsx", cli, "--database", databaseName, "--credentials", credentialsPath],
        { cwd: fileURLToPath(new URL("../", import.meta.url)), timeout: 45_000, windowsHide: true });
      const result = await run();
      const saved = JSON.parse(await readFile(credentialsPath, "utf8")) as { database: string; accounts: { username: string; password: string }[] };
      expect(saved.database).toBe(databaseName);
      expect(saved.accounts).toHaveLength(17);
      expect(saved.accounts.map(({ username }) => username)).toEqual(expect.arrayContaining(["owner", "admin", "member", "guest", "rich"]));
      expect(new Set(saved.accounts.map(({ username }) => username)).size).toBe(17);
      expect(new Set(saved.accounts.map(({ password }) => password))).toEqual(new Set(["password"]));
      expect(result.stdout).toContain("Created Alder Works");
      for (const account of saved.accounts) expect(result.stdout + result.stderr).not.toContain(account.password);
      await expect(run()).rejects.toThrow("EEXIST");
    } finally {
      if (created) await admin.em.getConnection().execute(`drop database "${databaseName}" with (force)`);
      await admin.close(true);
      await unlink(credentialsPath).catch((error: NodeJS.ErrnoException) => { if (error.code !== "ENOENT") throw error; });
      await rmdir(directory);
    }
  }, 60_000);
});
