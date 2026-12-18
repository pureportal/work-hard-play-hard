import { afterEach, describe, expect, it } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";

type TestApplication = Awaited<ReturnType<typeof createTestApplication>>;

const applications: TestApplication[] = [];

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

async function office(): Promise<TestApplication> {
  const context = await createTestApplication({ database: new MemoryDatabase(), fixture: true });
  applications.push(context);
  return context;
}

function api(context: TestApplication, cookie: string | undefined, method: "GET" | "POST" | "PUT", path: string, payload?: Record<string, unknown>) {
  return context.app.inject({ method, url: `/api/v1${path}`, headers: authHeaders(cookie), ...(payload ? { payload } : {}) });
}

describe("office API", () => {
  it("serves the document and the signed-in person", async () => {
    const context = await office();
    const cookie = await context.signIn("maya");

    expect((await context.app.inject({ url: "/api/v1/openapi.json" })).json()).toMatchObject({ info: { title: "Northstar" } });
    expect((await api(context, cookie, "GET", "/me")).json()).toMatchObject({ id: "user-maya", webUrl: "http://localhost:5173/open/member/user-maya" });
    expect((await api(context, undefined, "GET", "/me")).statusCode).toBe(401);
  });

  it("serves the public routes agents look for", async () => {
    const context = await office();

    for (const path of ["/api/docs", "/icon.svg", "/icon-512.png", "/.well-known/oauth-protected-resource/mcp", "/.well-known/oauth-authorization-server"]) {
      expect((await context.app.inject({ url: path })).statusCode, path).toBe(200);
    }
  });

  it("sets the status and finds people by it", async () => {
    const context = await office();
    const cookie = await context.signIn("maya");

    const updated = await api(context, cookie, "PUT", "/statuses/current", { availability: "busy" });
    const busy = await api(context, cookie, "GET", "/members?availability=busy");

    expect(updated.statusCode).toBe(200);
    expect(busy.json().items.map((member: { id: string }) => member.id)).toContain("user-maya");
  });

  it("posts and finds messages only where the person can read", async () => {
    const context = await office();
    const maya = await context.signIn("maya");
    const theo = await context.signIn("theo");

    const posted = await api(context, maya, "POST", "/conversations/conversation-leo/messages", { body: "Standup notes are ready" });
    const found = await api(context, maya, "GET", "/messages?query=standup%20notes");
    const hidden = await api(context, theo, "GET", "/messages?query=standup%20notes");
    const refused = await api(context, theo, "POST", "/conversations/conversation-leo/messages", { body: "Let me in" });

    expect(posted.statusCode).toBe(201);
    expect(posted.headers.location).toBe(`/api/v1/messages/${posted.json().id}`);
    expect(found.json().items.map((message: { id: string }) => message.id)).toEqual([posted.json().id]);
    expect(hidden.json().items).toEqual([]);
    expect(refused.statusCode).toBe(404);
  });

  it("queues message and presence events for subscribed webhooks", async () => {
    const context = await office();
    const cookie = await context.signIn("maya");

    const subscribed = await api(context, cookie, "POST", "/webhook-subscriptions", { url: "https://hooks.invalid/northstar", eventTypes: ["northstar.message.posted", "northstar.presence.changed"] });
    const posted = await api(context, cookie, "POST", "/conversations/conversation-team/messages", { body: "Lunch at noon" });
    await api(context, cookie, "PUT", "/statuses/current", { availability: "dnd" });
    const { pool } = context.identity.identity.auth.context;
    await expect.poll(async () => (await pool.query("select 1 from webhook_deliveries")).rowCount).toBe(2);
    const { rows } = await pool.query<{ event_type: string; payload: string }>("select event_type, payload from webhook_deliveries order by event_type");

    expect(subscribed.statusCode).toBe(201);
    expect(rows.map((row) => row.event_type)).toEqual(["northstar.message.posted", "northstar.presence.changed"]);
    expect(JSON.parse(rows[0]!.payload)).toMatchObject({ data: { conversationId: "conversation-team", authorId: "user-maya" }, subject: { webUrl: `http://localhost:5173/open/message/${posted.json().id}` } });
    expect(JSON.parse(rows[1]!.payload)).toMatchObject({ data: { memberId: "user-maya", availability: "dnd" }, subject: { webUrl: "http://localhost:5173/open/member/user-maya" } });
  });
});
