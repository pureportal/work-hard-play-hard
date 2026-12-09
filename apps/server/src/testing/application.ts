import type { Mailer } from "@pureportal/auth";
import { createApplication } from "../app.js";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { WorkspaceStore } from "../store.js";
import { WorldRuntime } from "../world/world-runtime.js";
import { createTestData } from "./workspace-data.js";
import { createTestBilling } from "./billing.js";
import { authHeaders, createTestAccounts, resetTestDatabase, signIn, TEST_ORIGIN, TEST_PASSWORD, testIdentitySettings } from "./identity.js";

type TestApplicationOptions = Omit<Parameters<typeof createApplication>[0], "database" | "identity"> & {
  database?: MemoryDatabase;
  fixture?: boolean;
  mailer?: Mailer;
};

const identityDatabases = new WeakMap<MemoryDatabase, string>();

export async function createTestApplication(
  { fixture = false, database = new MemoryDatabase(), mailer, ...options }: TestApplicationOptions = {},
) {
  const identityDatabase = await identityDatabaseFor(database);
  if (fixture && !await database.loadWorkspaceState()) await populateTestWorkspace(database);
  const billing = options.billing ?? await createTestBilling();
  const identity = testIdentitySettings(identityDatabase, mailer);
  const context = await createApplication({ clientUrl: TEST_ORIGIN, ...options, billing, database, identity }).catch(async (error: unknown) => {
    await identity.pool.end();
    throw error;
  });
  return {
    ...context,
    signIn: (username: string) => {
      const member = context.store.getMembers().find((candidate) => candidate.email.split("@")[0] === username);
      return signIn(context.app, member?.email ?? `${username}@northstar.studio`);
    },
  };
}

async function identityDatabaseFor(database: MemoryDatabase): Promise<string> {
  const existing = identityDatabases.get(database);
  if (existing) return existing;
  const created = await resetTestDatabase();
  identityDatabases.set(database, created);
  return created;
}

export async function populateTestWorkspace(database: MemoryDatabase): Promise<void> {
  const identityDatabase = await identityDatabaseFor(database);
  const store = new WorkspaceStore(createTestData());
  const runtime = new WorldRuntime(store);
  try {
    await database.saveWorkspaceState({ players: runtime.serializePlayers(), store: store.exportMutableState() });
    await createTestAccounts(identityDatabase, store.getMembers(), store.getCorporateIdentity().applicationName);
  } finally {
    runtime.stop();
  }
}

export async function createFirstOwner(context: Awaited<ReturnType<typeof createTestApplication>>, email: string): Promise<string> {
  await context.app.ready();
  const token = await context.identity.identity.auth.issueSetupToken();
  const response = await context.app.inject({
    method: "POST",
    url: "/auth/setup",
    headers: authHeaders(),
    payload: { token, email, password: TEST_PASSWORD },
  });
  if (response.statusCode !== 200) throw new Error(`Setup failed: ${response.statusCode} ${response.body}`);
  return response.cookies.map((cookie) => `${cookie.name}=${cookie.value}`).join("; ");
}
