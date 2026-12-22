import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { authHeaders, TEST_ORIGIN } from "../testing/identity.js";
import { northstarPrompts } from "./mcp-features.js";

type TestApplication = Awaited<ReturnType<typeof createTestApplication>>;

const PROTOCOL = "2026-07-28";
const applications: TestApplication[] = [];
const document = JSON.parse(readFileSync(new URL("../../../../openapi/northstar.openapi.json", import.meta.url), "utf8")) as {
  paths: Record<string, Record<string, { operationId?: string }>>;
};
const operations = new Set(Object.values(document.paths).flatMap((methods) => Object.values(methods).map((operation) => operation.operationId)));

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

describe("MCP prompts", () => {
  it("offers three to six prompts", () => {
    expect(northstarPrompts.length).toBeGreaterThanOrEqual(3);
    expect(northstarPrompts.length).toBeLessThanOrEqual(6);
  });

  it.each(northstarPrompts.map((prompt) => [prompt.name, prompt] as const))("%s names only operations Northstar offers", async (_name, prompt) => {
    const values = Object.fromEntries(prompt.arguments.map((argument) => [argument.name, "Example"]));
    const messages = await prompt.messages(values, { userId: "user", tenantId: "office", scopes: ["mcp:read"], via: "mcp", grantId: null, clientId: null });
    const text = messages.map((message) => (message.content.type === "text" ? message.content.text : "")).join("\n");
    const named = text.match(/\b[a-z]+(?:_[a-z]+)+\b/g) ?? [];
    expect(named.filter((name) => !operations.has(name))).toEqual([]);
  });

  it("lists the prompts over MCP", async () => {
    const context = await createTestApplication({ database: new MemoryDatabase(), fixture: true });
    applications.push(context);
    const created = await context.app.inject({
      method: "POST",
      url: "/api/v1/access-tokens",
      headers: authHeaders(await context.signIn("maya")),
      payload: { name: "Prompt reader", scopes: ["mcp:read"], expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
    });
    const { token } = created.json<{ token: string }>();

    const response = await context.app.inject({
      method: "POST",
      url: "/mcp",
      headers: {
        authorization: `Bearer ${token}`,
        host: new URL(TEST_ORIGIN).host,
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        "mcp-protocol-version": PROTOCOL,
        "mcp-method": "prompts/list",
      },
      payload: {
        jsonrpc: "2.0",
        id: 1,
        method: "prompts/list",
        params: {
          _meta: {
            "io.modelcontextprotocol/protocolVersion": PROTOCOL,
            "io.modelcontextprotocol/clientInfo": { name: "northstar-test", version: "1.0.0" },
            "io.modelcontextprotocol/clientCapabilities": {},
          },
        },
      },
    });

    expect(response.json<{ result: { prompts: { name: string }[] } }>().result.prompts.map((prompt) => prompt.name)).toEqual(["catch_up", "find_person", "prepare_meeting"]);
  });
});
