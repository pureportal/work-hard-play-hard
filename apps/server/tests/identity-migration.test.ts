import { randomUUID } from "node:crypto";
import { MikroORM } from "@mikro-orm/postgresql";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { Migration20261208120000 } from "../src/migrations/Migration20261208120000.js";
import { createDatabaseConfig } from "../src/persistence/database-config.js";

const MIGRATED_ACCOUNT_ID = "0192f6a0-0000-7000-8000-000000000001";
const LINKED_TABLES = ["game_guide_states", "github_connections", "spotify_connections"];

const LEGACY_SCHEMA = `
  create table auth_accounts (id varchar(255) primary key, username varchar(255) unique not null, email varchar(255) unique not null,
    password_hash varchar(255) not null, created_at timestamptz not null);
  create table auth_sessions (token_hash varchar(255) primary key, user_id varchar(255) references auth_accounts (id) on delete cascade);
  create table auth_magic_links (token_hash varchar(255) primary key);
  create table auth_password_resets (token_hash varchar(255) primary key);
  create table auth_registration_links (token_hash varchar(255) primary key);
  create table invitations (id varchar(255) primary key, email varchar(255) not null);
  create table members (id varchar(255) primary key, name varchar(255) not null, role varchar(255) not null);
  create table workspace_settings (id varchar(255) primary key, corporate_identity jsonb not null, registration_settings jsonb not null);
  ${LINKED_TABLES.map((table) => `create table ${table} (user_id varchar(255) primary key,
    constraint ${table}_user_id_foreign foreign key (user_id) references auth_accounts (id) on update cascade on delete cascade);`).join("\n")}
`;

function databaseEnvironment(name: string) {
  const url = new URL(process.env.NORTHSTAR_TEST_POSTGRES_URL!);
  return {
    POSTGRES_DB_HOST: url.hostname,
    POSTGRES_DB_PORT: url.port,
    POSTGRES_DB_USERNAME: decodeURIComponent(url.username),
    POSTGRES_DB_PASSWORD: decodeURIComponent(url.password),
    POSTGRES_DB_NAME: name,
  };
}

describe("identity migration", () => {
  it("moves accounts and registration settings into the kit, keeps member links, and drops the old credentials", async () => {
    const name = `northstar_identity_${randomUUID().replaceAll("-", "")}`;
    const admin = new pg.Client({ connectionString: process.env.NORTHSTAR_TEST_POSTGRES_URL });
    await admin.connect();
    await admin.query(`create database ${name}`);
    const orm = await MikroORM.init(createDatabaseConfig(databaseEnvironment(name)));
    try {
      const db = orm.em.fork();
      await db.execute(LEGACY_SCHEMA);
      await db.execute(`insert into auth_accounts (id, username, email, password_hash, created_at) values
        ('user-maya', 'maya', ' Maya@Northstar.Studio ', 'scrypt-hash', '2026-09-01T00:00:00Z'),
        ('user-leo', 'leo', 'leo@northstar.studio', 'scrypt-hash', '2026-09-02T00:00:00Z'),
        ('${MIGRATED_ACCOUNT_ID}', 'orphan', 'orphan@northstar.studio', 'scrypt-hash', '2026-09-03T00:00:00Z')`);
      await db.execute("insert into auth_sessions values ('session', 'user-maya')");
      await db.execute("insert into invitations values ('invite', 'new@northstar.studio')");
      await db.execute("insert into members values ('user-maya', 'Maya Chen', 'owner'), ('user-leo', 'Leo Martins', 'guest')");
      await db.execute(`insert into workspace_settings values ('workspace', '{"applicationName":"Studio North"}',
        '{"enabled":true,"invitationRequired":false,"whitelistedDomains":["northstar.studio","intranet","bad_domain.example"],"defaultRole":"guest"}')`);
      await db.execute("insert into game_guide_states values ('user-leo')");

      await db.transactional(async (transaction) => {
        const migration = new Migration20261208120000(orm.em.getDriver(), orm.config);
        migration.setTransactionContext(transaction.getTransactionContext()!);
        migration.up();
        for (const query of migration.getQueries()) await migration.execute(query);
      });

      const users = await db.execute<{ id: string; email: string; display_name: string }[]>(
        "select id::text, email, display_name from users order by email",
      );
      expect(users.map(({ email, display_name }) => ({ email, display_name }))).toEqual([
        { email: "leo@northstar.studio", display_name: "Leo Martins" },
        { email: "maya@northstar.studio", display_name: "Maya Chen" },
        { email: "orphan@northstar.studio", display_name: "orphan" },
      ]);
      expect(users.find((user) => user.email === "orphan@northstar.studio")!.id).toBe(MIGRATED_ACCOUNT_ID);
      expect(await db.execute(`
        select ma.member_id, u.email, om.role from member_accounts ma join users u on u.id = ma.user_id
        left join organization_members om on om.user_id = ma.user_id order by ma.member_id`)).toEqual([
        { member_id: MIGRATED_ACCOUNT_ID, email: "orphan@northstar.studio", role: null },
        { member_id: "user-leo", email: "leo@northstar.studio", role: "guest" },
        { member_id: "user-maya", email: "maya@northstar.studio", role: "owner" },
      ]);
      expect(await db.execute("select name, slug from organizations")).toEqual([{ name: "Studio North", slug: "northstar" }]);
      expect(await db.execute("select registration, registration_domains from auth_settings"))
        .toEqual([{ registration: "open", registration_domains: ["northstar.studio"] }]);
      expect(await db.execute("select registration_settings from workspace_settings"))
        .toEqual([{ registration_settings: { defaultRole: "guest" } }]);
      expect(await db.execute("select count(*)::int as count from auth_passwords")).toEqual([{ count: 0 }]);
      expect(await db.execute("select count(*)::int as count from auth_sessions")).toEqual([{ count: 0 }]);
      expect(await db.execute(`
        select conrelid::regclass::text as table_name, confrelid::regclass::text as target from pg_constraint
        where conname like '%_user_id_foreign' and conrelid::regclass::text in (?, ?, ?) order by 1`, LINKED_TABLES))
        .toEqual(LINKED_TABLES.map((table_name) => ({ table_name, target: "member_accounts" })));
      expect(await db.execute(`
        select table_name from information_schema.tables where table_schema = 'public'
        and table_name in ('auth_accounts', 'auth_magic_links', 'auth_password_resets', 'auth_registration_links', 'invitations')`)).toEqual([]);
      await db.execute("delete from users where email = 'leo@northstar.studio'");
      expect(await db.execute("select count(*)::int as count from game_guide_states")).toEqual([{ count: 0 }]);
    } finally {
      await orm.close(true);
      try {
        await admin.query(`drop database ${name}`);
      } finally {
        await admin.end();
      }
    }
  }, 120_000);
});
