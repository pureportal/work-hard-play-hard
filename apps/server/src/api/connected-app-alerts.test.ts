import { afterEach, describe, expect, it } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { authHeaders, TEST_ORIGIN } from "../testing/identity.js";

type TestApplication = Awaited<ReturnType<typeof createTestApplication>>;

const PROTOCOL = "2026-07-28";
const applications: TestApplication[] = [];

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

async function callTool(context: TestApplication, token: string, name: string): Promise<void> {
  const response = await context.app.inject({
    method: "POST",
    url: "/mcp",
    headers: {
      authorization: `Bearer ${token}`,
      host: new URL(TEST_ORIGIN).host,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL,
      "mcp-method": "tools/call",
      "mcp-name": name,
    },
    payload: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name,
        arguments: {},
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL,
          "io.modelcontextprotocol/clientInfo": { name: "northstar-test", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    },
  });
  expect(response.statusCode).toBe(200);
}

describe("connected app alerts", () => {
  it("keeps one alert per grant and kind a day for the owner", async () => {
    const context = await createTestApplication({ database: new MemoryDatabase(), fixture: true });
    applications.push(context);
    const headers = authHeaders(await context.signIn("maya"));
    const created = await context.app.inject({
      method: "POST",
      url: "/api/v1/access-tokens",
      headers,
      payload: { name: "Night agent", scopes: ["mcp:read"], expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
    });
    expect(created.statusCode).toBe(201);
    const { id, token } = created.json<{ id: string; token: string }>();

    await callTool(context, token, "get_me");
    await callTool(context, token, "list_rooms");

    const alerts = await context.app.inject({ url: "/api/v1/connected-app-alerts", headers });
    expect(alerts.json<{ items: unknown[] }>().items).toMatchObject([{ connectionId: id, kind: "first_call", tool: "get_me" }]);
  });
});
