import { createHash } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import WebSocket from "ws";
import type { ApplicationContext } from "../app.js";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { SPOTIFY_SCOPES } from "./spotify-client.js";
import { playbackBody, spotifyRecord, spotifyTestConfig, testTrackId } from "./spotify-test-fixtures.js";

const contexts: ApplicationContext[] = [];
const sockets: WebSocket[] = [];
afterEach(async () => {
  for (const socket of sockets.splice(0)) socket.terminate();
  await Promise.all(contexts.splice(0).map(({ app }) => app.close()));
});

async function setup(connected = false) {
  const database = new MemoryDatabase();
  if (connected) {
    await database.saveSpotifyConnection(spotifyRecord());
    await database.saveSpotifyConnection(spotifyRecord("user-leo", false));
  }
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => String(url).endsWith("/api/token")
    ? Response.json({ access_token: "test-access", refresh_token: "test-refresh", expires_in: 3600, scope: SPOTIFY_SCOPES.join(" ") })
    : String(url).endsWith("/play") ? new Response(null, { status: 204 }) : Response.json(playbackBody()));
  const context = await createTestApplication({ database, fixture: true, spotifyConfig: spotifyTestConfig, spotifyFetch: fetcher });
  contexts.push(context);
  const session = await context.signIn("maya");
  const cookie = session;
  return { ...context, database, fetcher, cookie };
}

describe("Spotify connections", () => {
  it("completes a session-bound PKCE flow, defaults sharing off, and rejects replay", async () => {
    const { app, cookie, fetcher, database } = await setup();
    const start = await app.inject({ method: "POST", url: "/api/v1/spotify-connections/authorize", headers: authHeaders(cookie), payload: {} });
    expect(start.statusCode).toBe(200);
    const authorize = new URL(start.json().url);
    expect(authorize.origin).toBe("https://accounts.spotify.com");
    expect(authorize.searchParams.get("scope")).toBe(SPOTIFY_SCOPES.join(" "));
    expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
    const callback = `/v1/spotify/callback?state=${authorize.searchParams.get("state")}&code=test-code`;
    const callbackCookie = `${cookie}; ${start.cookies[0]!.name}=${start.cookies[0]!.value}`;
    const result = await app.inject({ url: callback, headers: { cookie: callbackCookie } });
    expect(result.headers.location).toBe("http://localhost:5173/?spotify=connected");
    const exchange = fetcher.mock.calls[0]![1]!.body as URLSearchParams;
    expect(createHash("sha256").update(exchange.get("code_verifier")!).digest("base64url")).toBe(authorize.searchParams.get("code_challenge"));
    expect(exchange.has("client_secret")).toBe(false);
    const status = await app.inject({ url: "/api/v1/spotify-connections/current", headers: authHeaders(cookie) });
    expect(status.json()).toMatchObject({ configured: true, connected: true, sharing: false });
    expect(status.headers["cache-control"]).toBe("no-store");
    expect(status.body).not.toContain("test-access");
    expect(JSON.stringify(await database.loadSpotifyConnections())).not.toContain("test-refresh");
    const replay = await app.inject({ url: callback, headers: { cookie: callbackCookie } });
    expect(replay.headers.location).toContain("spotify=error");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const disconnect = await app.inject({ method: "DELETE", url: "/api/v1/spotify-connections/current", headers: authHeaders(cookie) });
    expect(disconnect.statusCode).toBe(204);
    expect(await database.loadSpotifyConnections()).toEqual([]);
  });

  it("rejects missing cookie, wrong session, CSRF, and a callback after disconnect", async () => {
    const { app, signIn, cookie, fetcher } = await setup();
    expect((await app.inject({ method: "POST", url: "/api/v1/spotify-connections/authorize", payload: {} })).statusCode).toBe(401);
    expect((await app.inject({ method: "POST", url: "/api/v1/spotify-connections/authorize", headers: { ...authHeaders(cookie), origin: "https://attacker.example" }, payload: {} })).statusCode).toBe(403);
    const start = await app.inject({ method: "POST", url: "/api/v1/spotify-connections/authorize", headers: authHeaders(cookie), payload: {} });
    const state = new URL(start.json().url).searchParams.get("state");
    const callback = `/v1/spotify/callback?state=${state}&code=test-code`;
    expect((await app.inject({ url: callback, headers: { cookie } })).headers.location).toContain("spotify=error");
    const otherSession = await signIn("maya");
    expect((await app.inject({ url: callback, headers: { cookie: `${otherSession}; whph_spotify_state=${state}` } })).headers.location).toContain("spotify=error");
    await app.inject({ method: "DELETE", url: "/api/v1/spotify-connections/current", headers: authHeaders(cookie) });
    expect((await app.inject({ url: callback, headers: { cookie: `${cookie}; whph_spotify_state=${state}` } })).headers.location).toContain("spotify=error");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("handles declined consent and missing setup without creating a connection", async () => {
    const { app, cookie, fetcher } = await setup();
    const start = await app.inject({ method: "POST", url: "/api/v1/spotify-connections/authorize", headers: authHeaders(cookie), payload: {} });
    const state = new URL(start.json().url).searchParams.get("state");
    const declined = await app.inject({ url: `/v1/spotify/callback?state=${state}&error=access_denied`, headers: { cookie: `${cookie}; whph_spotify_state=${state}` } });
    expect(declined.headers.location).toContain("spotify=cancelled");
    expect(fetcher).not.toHaveBeenCalled();
    const disabled = await createTestApplication({ database: new MemoryDatabase(), fixture: true, spotifyConfig: null });
    contexts.push(disabled);
    const login = await disabled.signIn("maya");
    const response = await disabled.app.inject({ method: "POST", url: "/api/v1/spotify-connections/authorize", headers: authHeaders(login), payload: {} });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toMatchObject({ code: "unavailable", reason: "spotify_not_configured" });
  });

  it("broadcasts updates to two players, shares one poll across tabs, and controls the listener’s device", async () => {
    const { app, spotify, signIn, fetcher, cookie } = await setup(true);
    await spotify.setSharing("user-maya", false);
    await app.listen({ host: "127.0.0.1", port: 0 });
    const address = app.server.address() as AddressInfo;
    const leo = await signIn("leo");
    const leoCookie = leo;
    const events: unknown[][] = [[], [], []];
    for (const [index, loginCookie] of [cookie, cookie, leoCookie].entries()) {
      const socket = new WebSocket(`ws://127.0.0.1:${address.port}/v1/realtime?floorId=floor-studio`, { headers: { cookie: loginCookie } });
      sockets.push(socket);
      socket.on("message", (data) => events[index]!.push(JSON.parse(data.toString())));
      await vi.waitFor(() => expect(events[index]!.some((event) => (event as { type: string }).type === "spotify.snapshot")).toBe(true), { timeout: 10_000 });
    }
    const enabled = await app.inject({ method: "PATCH", url: "/api/v1/spotify-connections/current", headers: authHeaders(cookie), payload: { sharing: true } });
    expect(enabled.json().sharing).toBe(true);
    spotify.tick();
    await vi.waitFor(() => expect(spotify.snapshot()).toHaveLength(1), { timeout: 10_000 });
    await vi.waitFor(() => expect(events.every((list) => list.some((event) => (event as { type: string }).type === "spotify.activity"))).toBe(true), { timeout: 10_000 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    const play = await app.inject({ method: "POST", url: "/api/v1/spotify-connections/play", headers: authHeaders(leoCookie), payload: { memberId: "user-maya", trackId: testTrackId } });
    expect(play.json()).toEqual({ trackId: testTrackId });
    expect(fetcher.mock.calls.at(-1)![1]!.headers).toMatchObject({ authorization: "Bearer test-access-user-leo" });
    sockets[0]!.close();
    await new Promise<void>((resolve) => sockets[0]!.once("close", () => resolve()));
    expect(spotify.snapshot()).toHaveLength(1);
    const sharing = await app.inject({ method: "PATCH", url: "/api/v1/spotify-connections/current", headers: authHeaders(cookie), payload: { sharing: false } });
    expect(sharing.json().sharing).toBe(false);
    await vi.waitFor(() => expect(events[2]!.some((event) => (event as { type: string; activity?: unknown }).type === "spotify.activity" && (event as { activity: unknown }).activity === null)).toBe(true), { timeout: 10_000 });
    expect(JSON.stringify(events)).not.toContain("test-access");
  });
});
