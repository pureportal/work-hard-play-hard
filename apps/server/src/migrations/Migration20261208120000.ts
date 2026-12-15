import { Migration } from "@mikro-orm/migrations";
import { identityMigrations, MEMBER_ACCOUNTS_SQL } from "../identity/schema.js";

const REGISTRATION_DOMAIN_PATTERN = String.raw`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9]){0,1}\.)+[a-z]{2,63}$`;
const UUID_PATTERN ="^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$";

export class Migration20261208120000 extends Migration {
  override up(): void {
    this.addSql('drop table "auth_sessions", "auth_magic_links", "auth_password_resets", "auth_registration_links";');
    for (const migration of identityMigrations) this.addSql(migration.sql);
    this.addSql(`insert into auth_settings (registration, registration_domains, passkey, password, email_code, email_link, pureportal)
      select case when ("registration_settings"->>'enabled')::boolean and not ("registration_settings"->>'invitationRequired')::boolean
          then 'open' else 'closed' end,
        array(select domain from jsonb_array_elements_text("registration_settings"->'whitelistedDomains') domain
          where length(domain) <= 253 and domain ~ '${REGISTRATION_DOMAIN_PATTERN}'), true, true, true, true, false
      from "workspace_settings" limit 1;`);
    this.addSql(`update "workspace_settings" set "registration_settings" = jsonb_build_object('defaultRole', "registration_settings"->'defaultRole');`);
    this.addSql(MEMBER_ACCOUNTS_SQL);
    this.addSql('alter table "auth_accounts" add column "user_id" uuid;');
    this.addSql(`update "auth_accounts" set "user_id" = case when "id" ~* '${UUID_PATTERN}' then "id"::uuid else uuidv7() end;`);
    this.addSql(`insert into users (id, email, display_name, created_at, updated_at)
      select a.user_id, lower(trim(a.email)), coalesce(m.name, a.username), a.created_at, a.created_at
      from "auth_accounts" a left join "members" m on m.id = a.id;`);
    this.addSql('insert into member_accounts (member_id, user_id) select "id", "user_id" from "auth_accounts";');
    this.addSql(`insert into organizations (name, slug)
      select coalesce((select corporate_identity->>'applicationName' from "workspace_settings" limit 1), 'Northstar'), 'northstar'
      where exists (select 1 from member_accounts);`);
    this.addSql(`insert into organization_members (organization_id, user_id, role)
      select o.id, ma.user_id, m.role from member_accounts ma join "members" m on m.id = ma.member_id cross join organizations o;`);
    for (const table of ["game_guide_states", "github_connections", "spotify_connections"]) {
      this.addSql(`alter table "${table}" drop constraint "${table}_user_id_foreign";`);
      this.addSql(`alter table "${table}" add constraint "${table}_user_id_foreign" foreign key ("user_id") references "member_accounts" ("member_id") on update cascade on delete cascade;`);
    }
    this.addSql('drop table "invitations", "auth_accounts";');
  }
}
