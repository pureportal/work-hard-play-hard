import { Migration } from "@mikro-orm/migrations";
import { operatorMigrations } from "../identity/schema.js";

export class Migration20261225030000 extends Migration {
  override up(): void {
    for (const migration of operatorMigrations) this.addSql(migration.sql);
  }
}
