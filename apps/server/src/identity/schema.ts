import { idempotencyMigrations } from "@pureportal/api/pg";
import { authMigrations } from "@pureportal/auth";
import { oauthMigrations } from "@pureportal/oauth/pg";
import { serverMigrations } from "@pureportal/server/pg";
import { webhookMigrations } from "@pureportal/webhooks/pg";

type SqlMigration = { id: string; sql: string };

function pinned(migrations: readonly SqlMigration[], ids: readonly string[]): SqlMigration[] {
  return ids.map((id) => {
    const migration = migrations.find((candidate) => candidate.id === id);
    if (!migration) throw new Error(`The kit no longer ships the migration ${id}.`);
    return migration;
  });
}

const kitMigrations = [...authMigrations, ...oauthMigrations, ...idempotencyMigrations, ...serverMigrations, ...webhookMigrations];

export const identityMigrations = pinned(kitMigrations, [
  "pureportal_auth_0001_core",
  "pureportal_auth_0002_organizations",
  "pureportal_auth_0003_settings",
  "pureportal_oauth_0001",
]);

export const agentAccessMigrations = pinned(kitMigrations, [
  "pureportal_oauth_0002",
  "pureportal_api_0001",
  "pureportal_server_0001",
  "pureportal_webhooks_0001",
]);

export const MEMBER_ACCOUNTS_SQL = `create table "member_accounts" ("member_id" varchar(255) not null, "user_id" uuid not null, constraint "member_accounts_pkey" primary key ("member_id"));
alter table "member_accounts" add constraint "member_accounts_user_id_unique" unique ("user_id");
alter table "member_accounts" add constraint "member_accounts_user_id_foreign" foreign key ("user_id") references users ("id") on delete cascade;`;
