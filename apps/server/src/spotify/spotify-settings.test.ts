import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { spotifyRecord, spotifyTestConfig } from "./spotify-test-fixtures.js";

const applications: Awaited<ReturnType<typeof createTestApplication>>[] = [];
afterEach(async () => { await Promise.all(applications.splice(0).map(({ app }) => app.close())); });

async function setup() {
  const database = new MemoryDatabase();
  await database.saveSpotifyConnection(spotifyRecord());
  const context = await createTestApplication({ fixture: true, database, spotifyConfig: spotifyTestConfig });
  applications.push(context);
  const headersOf = async (name: string) => authHeaders(await context.signIn(name));
  return { ...context, database, headersOf };
}

const settings = { clientId: "newclient123", redirectUri: "https://office.example.com/v1/spotify/callback" };

describe("Spotify server administration", () => {
  it("limits configuration to server roles and never exposes the encryption key", async () => {
    const { app, headersOf } = await setup();
    expect((await app.inject({ url: "/api/v1/spotify-settings" })).statusCode).toBe(401);
    for (const name of ["jonas", "noah"]) {
      expect((await app.inject({ url: "/api/v1/spotify-settings", headers: await headersOf(name) })).statusCode).toBe(403);
    }
    const result = await app.inject({ url: "/api/v1/spotify-settings", headers: await headersOf("leo") });
    expect(result.statusCode).toBe(200);
    expect(result.json()).toEqual({ clientId: spotifyTestConfig.clientId, redirectUri: spotifyTestConfig.redirectUri, encryptionReady: true });
    expect(result.headers["cache-control"]).toBe("no-store");
  });

  it("persists app settings, disconnects previous accounts and uses the new app for connections", async () => {
    const { app, headersOf, database, store } = await setup();
    const organisation = structuredClone(store.getOrganisation());
    const headers = await headersOf("leo");
    const result = await app.inject({ method: "PUT", url: "/api/v1/spotify-settings", headers, payload: settings });
    expect(result.statusCode).toBe(200);
    expect((await database.loadWorkspaceState())!.store.spotifyAppSettings).toEqual(settings);
    expect(await database.loadSpotifyConnections()).toEqual([]);
    expect(store.getOrganisation()).toEqual(organisation);
    const connection = await app.inject({ method: "POST", url: "/api/v1/spotify-connections/authorize", headers, payload: {} });
    expect(new URL(connection.json().url).searchParams.get("client_id")).toBe(settings.clientId);
  });

  it("rejects insecure and malformed callback URLs", async () => {
    const { app, headersOf, store } = await setup();
    const headers = await headersOf("maya");
    const previous = store.getSpotifyAppSettings();
    for (const redirectUri of ["http://office.example.com/v1/spotify/callback", "https://user:password@office.example.com/v1/spotify/callback", "https://office.example.com/wrong", "https://office.example.com/v1/spotify/callback?token=x"]) {
      expect((await app.inject({ method: "PUT", url: "/api/v1/spotify-settings", headers, payload: { ...settings, redirectUri } })).statusCode).toBe(422);
    }
    expect(store.getSpotifyAppSettings()).toEqual(previous);
  });

  it("restores settings when saving fails and permits retrying failed reconfiguration", async () => {
    const { app, headersOf, database, store } = await setup();
    const headers = await headersOf("maya");
    const previous = store.getSpotifyAppSettings();
    vi.spyOn(database, "saveWorkspaceState").mockRejectedValueOnce(new Error("save failed"));
    expect((await app.inject({ method: "PUT", url: "/api/v1/spotify-settings", headers, payload: settings })).statusCode).toBe(500);
    expect(store.getSpotifyAppSettings()).toEqual(previous);
    vi.spyOn(database, "removeSpotifyConnection").mockRejectedValueOnce(new Error("connection cleanup failed"));
    expect((await app.inject({ method: "PUT", url: "/api/v1/spotify-settings", headers, payload: settings })).statusCode).toBe(503);
    expect((await app.inject({ method: "PUT", url: "/api/v1/spotify-settings", headers, payload: settings })).statusCode).toBe(200);
    expect(await database.loadSpotifyConnections()).toEqual([]);
  });
});
