import { Migration } from "@mikro-orm/migrations";
import { CONNECTED_APP_ALERTS_SQL } from "../identity/schema.js";

export class Migration20261222140000 extends Migration {
  override up(): void {
    this.addSql(CONNECTED_APP_ALERTS_SQL);
  }
}
