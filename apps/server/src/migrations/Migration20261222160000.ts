import { Migration } from "@mikro-orm/migrations";
import { toolCallAlertMigrations } from "../identity/schema.js";

export class Migration20261222160000 extends Migration {
  override up(): void {
    for (const migration of toolCallAlertMigrations) this.addSql(migration.sql);
  }
}
