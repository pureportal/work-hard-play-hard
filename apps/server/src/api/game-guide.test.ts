import { afterEach, describe, expect, it, vi } from "vitest";
import type { ApplicationContext } from "../app.js";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";

const GUIDE = "/api/v1/game-guides/current";
const contexts: ApplicationContext[] = [];
afterEach(async () => {
  await Promise.all(contexts.splice(0).map(context => context.app.close()));
  vi.restoreAllMocks();
});

async function setup(database = new MemoryDatabase()) {
  const context = await createTestApplication({ database, fixture: true, spotifyConfig: null, githubConfig: null });
  contexts.push(context);
  const session = await context.signIn("maya");
  return { ...context, database, headers: authHeaders(session) };
}

describe("Game guide state", () => {
  it("persists start, skip, completion and replay across application restarts", async () => {
    const { app, database, headers } = await setup();
    expect((await app.inject({ url: GUIDE, headers })).json()).toEqual({ status: null });
    for (const status of ["started", "skipped", "started", "completed"]) {
      const saved = await app.inject({ method: "PUT", url: GUIDE, headers, payload: { status } });
      expect(saved.statusCode).toBe(200);
      expect(saved.json()).toEqual({ status });
      expect(await database.loadGameGuideStatus("user-maya")).toBe(status);
    }
    await app.close();
    contexts.splice(0, 1);
    const restarted = await setup(database);
    expect((await restarted.app.inject({ url: GUIDE, headers: restarted.headers })).json()).toEqual({ status: "completed" });
  });

  it("requires a session, rejects invalid state and keeps each person's progress apart", async () => {
    const { app, signIn, database, headers } = await setup();
    expect((await app.inject({ url: GUIDE, headers: authHeaders() })).statusCode).toBe(401);
    expect((await app.inject({ method: "PUT", url: GUIDE, headers: authHeaders(), payload: { status: "skipped" } })).statusCode).toBe(401);
    for (const payload of [{ status: "unknown" }, { status: null }, {}]) {
      expect((await app.inject({ method: "PUT", url: GUIDE, headers, payload })).statusCode).toBe(422);
    }
    expect((await app.inject({ method: "PUT", url: GUIDE, headers: { ...headers, origin: "https://attacker.example" }, payload: { status: "skipped" } })).statusCode).toBe(403);
    await app.inject({ method: "PUT", url: GUIDE, headers, payload: { status: "skipped" } });
    const other = await signIn("leo");
    expect((await app.inject({ url: GUIDE, headers: authHeaders(other) })).json()).toEqual({ status: null });
    expect(await database.loadGameGuideStatus("user-maya")).toBe("skipped");
  });

  it("refuses personal access tokens", async () => {
    const { app, headers } = await setup();
    const created = await app.inject({ method: "POST", url: "/api/v1/access-tokens", headers, payload: { name: "Guide", scopes: ["mcp:read", "mcp:write"], expiresAt: new Date(Date.now() + 86_400_000).toISOString() } });
    expect(created.statusCode).toBe(201);
    const bearer = { authorization: `Bearer ${created.json().token}` };
    expect((await app.inject({ url: GUIDE, headers: bearer })).statusCode).toBe(403);
  });

  it("reports database failures without acknowledging an unsaved change", async () => {
    const { app, database, headers } = await setup();
    vi.spyOn(database, "saveGameGuideStatus").mockRejectedValue(new Error("Database unavailable"));
    expect((await app.inject({ method: "PUT", url: GUIDE, headers, payload: { status: "completed" } })).statusCode).toBe(500);
    expect(await database.loadGameGuideStatus("user-maya")).toBeNull();
    vi.spyOn(database, "loadGameGuideStatus").mockRejectedValue(new Error("Database unavailable"));
    expect((await app.inject({ url: GUIDE, headers })).statusCode).toBe(500);
  });
});
