import type { EntityManager, MikroORM } from "@mikro-orm/postgresql";
import type { WorkspacePersistenceState } from "../persistence/application-database.js";
import { databaseEntities } from "../persistence/entities/index.js";
import { PostgreSqlWorkspaceRepository } from "../persistence/postgresql-workspace-repository.js";
import type { WorkplaceAccount } from "./workplace.js";

export async function persistSimulatedWorkplace(orm: MikroORM, workspace: WorkspacePersistenceState, accounts: WorkplaceAccount[]): Promise<void> {
  await orm.em.transactional(async (entityManager) => {
    await entityManager.execute("select pg_advisory_xact_lock(734219, 1)");
    await assertEmptyWorkplaceDatabase(entityManager);
    await new PostgreSqlWorkspaceRepository(orm).save(workspace);
    const [organization] = await entityManager.execute<{ id: string }[]>(
      "insert into organizations (name, slug) values (?, 'northstar') returning id",
      [workspace.store.corporateIdentity.applicationName],
    );
    for (const account of accounts) {
      const [user] = await entityManager.execute<{ id: string }[]>(
        "insert into users (email, email_verified_at, display_name, created_at, updated_at) values (?, ?, ?, ?, ?) returning id",
        [account.email, account.createdAt, account.displayName, account.createdAt, account.createdAt],
      );
      await entityManager.execute("insert into auth_passwords (user_id, hash) values (?, ?)", [user!.id, account.passwordHash]);
      await entityManager.execute("insert into member_accounts (member_id, user_id) values (?, ?)", [account.memberId, user!.id]);
      await entityManager.execute(
        "insert into organization_members (organization_id, user_id, role) values (?, ?, ?)",
        [organization!.id, user!.id, account.role],
      );
    }
  });
}

export async function assertEmptyWorkplaceDatabase(entityManager: EntityManager): Promise<void> {
  const tables = await entityManager.execute<{ table_name: string }[]>(
    "select table_name from information_schema.tables where table_schema = current_schema() and table_type = 'BASE TABLE'",
  );
  const existing = new Set(tables.map(({ table_name }) => table_name));
  for (const entity of databaseEntities) {
    if (existing.has(entity.meta.tableName) && await entityManager.count<object>(entity.meta.class, {}) > 0) {
      throw new Error("Seeding requires an empty database. Use a separate database that has not been started as a server.");
    }
  }
}
