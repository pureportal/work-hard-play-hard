import { authMigrations } from "@pureportal/auth";
import { oauthMigrations } from "@pureportal/oauth/pg";

const AUTH_MIGRATION_IDS = new Set([
  "pureportal_auth_0001_core",
  "pureportal_auth_0002_organizations",
  "pureportal_auth_0003_settings",
]);

export const identityMigrations = [
  ...authMigrations.filter(({ id }) => AUTH_MIGRATION_IDS.has(id)),
  ...oauthMigrations,
];

export const MEMBER_ACCOUNTS_SQL = `create table "member_accounts" ("member_id" varchar(255) not null, "user_id" uuid not null, constraint "member_accounts_pkey" primary key ("member_id"));
alter table "member_accounts" add constraint "member_accounts_user_id_unique" unique ("user_id");
alter table "member_accounts" add constraint "member_accounts_user_id_foreign" foreign key ("user_id") references users ("id") on delete cascade;`;
