import { authMigrations, organizationMigrations } from "@pureportal/auth";
import { oauthMigrations } from "@pureportal/oauth/pg";

export const identityMigrations = [...authMigrations, ...organizationMigrations, ...oauthMigrations];

export const MEMBER_ACCOUNTS_SQL = `create table "member_accounts" ("member_id" varchar(255) not null, "user_id" uuid not null, constraint "member_accounts_pkey" primary key ("member_id"));
alter table "member_accounts" add constraint "member_accounts_user_id_unique" unique ("user_id");
alter table "member_accounts" add constraint "member_accounts_user_id_foreign" foreign key ("user_id") references users ("id") on delete cascade;`;
