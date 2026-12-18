import { Migration } from "@mikro-orm/migrations";
import { agentAccessMigrations } from "../identity/schema.js";

export class Migration20261218120000 extends Migration {
  override up(): void {
    for (const migration of agentAccessMigrations) this.addSql(migration.sql);
  }
}
