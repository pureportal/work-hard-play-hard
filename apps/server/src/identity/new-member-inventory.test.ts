import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createFirstOwner, createTestApplication, populateTestWorkspace } from "../testing/application.js";

const STARTER_SET = ["desk-straight", "chair-office", "decor-monitor", "decor-coffee", "decor-laptop"];
const applications: Awaited<ReturnType<typeof createTestApplication>>[] = [];
afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
  vi.restoreAllMocks();
});

async function application(options: Parameters<typeof createTestApplication>[0] = {}) {
  const context = await createTestApplication(options);
  applications.push(context);
  return context;
}

describe("new player starter inventory", () => {
  it("persists one starter set for the first owner across requests, restarts, and sign-ins", async () => {
    const database = new MemoryDatabase();
    const context = await application({ database });
    const cookie = await createFirstOwner(context, "starter@example.com");
    const first = await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } });
    expect(first.statusCode).toBe(200);
    const userId = first.json().currentUserId as string;
    const originalEconomy = context.store.getPlayerEconomy(userId);
    expect(originalEconomy.inventory.map((item) => item.assetId)).toEqual(STARTER_SET);
    expect(originalEconomy).toMatchObject({ coinBalance: 250, lifetimeEarned: 250, lifetimeSpent: 0 });
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } })).json().economy).toEqual(originalEconomy);
    expect((await database.loadWorkspaceState())!.store.economy.accounts.find((account) => account.userId === userId)!.inventory)
      .toEqual(originalEconomy.inventory);

    await context.app.close();
    const restarted = await application({ database });
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const signedIn = await restarted.signIn("starter");
      const bootstrap = await restarted.app.inject({ url: "/v1/bootstrap", headers: { cookie: signedIn } });
      expect(bootstrap.statusCode).toBe(200);
      expect(bootstrap.json().economy).toEqual(originalEconomy);
    }
  });

  it("does not backfill a saved player's empty inventory at startup or sign-in", async () => {
    const database = new MemoryDatabase();
    await populateTestWorkspace(database);
    const saved = (await database.loadWorkspaceState())!;
    for (const account of saved.store.economy.accounts) account.inventory = [];
    saved.store.economy.transactions = saved.store.economy.transactions.filter((transaction) => transaction.kind === "welcome");
    await database.saveWorkspaceState(saved);
    const context = await application({ database });
    const cookie = await context.signIn("maya");
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } })).statusCode).toBe(200);
    expect(context.store.getPlayerEconomy("user-maya").inventory).toEqual([]);
    expect(context.store.exportMutableState().economy).toEqual(saved.store.economy);
  });

  it("keeps a single starter set when the first save fails and a later request retries", async () => {
    const database = new MemoryDatabase();
    const context = await application({ database });
    const cookie = await createFirstOwner(context, "starter@example.com");
    vi.spyOn(database, "saveWorkspaceState").mockRejectedValueOnce(new Error("Database temporarily unavailable"));
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } })).statusCode).toBe(500);
    const member = context.store.getMembers().find((candidate) => candidate.email === "starter@example.com")!;
    const inventory = context.store.getPlayerEconomy(member.id).inventory;
    expect(inventory.map((item) => item.assetId)).toEqual(STARTER_SET);
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } })).statusCode).toBe(200);
    expect(context.store.getPlayerEconomy(member.id).inventory).toEqual(inventory);
    await context.app.close();

    const restarted = await application({ database });
    expect(restarted.store.getPlayerEconomy(member.id).inventory).toEqual(inventory);
    expect(restarted.store.getPlayerEconomy(member.id).coinBalance).toBe(250);
  });
});
