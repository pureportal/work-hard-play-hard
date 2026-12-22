import { expect, test } from "@pureportal/parity/playwright";

const PROTOCOL = "2026-07-28";

test("a connected access token shows its details and its recorded tool calls", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const signedIn = await page.request.post("/auth/password/sign-in", {
    headers: { origin },
    data: { login: "rowan@alder.example.test", password: "password" },
  });
  expect(signedIn.ok(), await signedIn.text()).toBe(true);
  const created = await page.request.post("/api/v1/access-tokens", {
    headers: { origin },
    data: { name: "Status script", scopes: ["mcp:read"], expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
  });
  expect(created.status(), await created.text()).toBe(201);
  const { token } = await created.json() as { token: string };
  const called = await page.request.post("/mcp", {
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": PROTOCOL,
      "mcp-method": "tools/call",
      "mcp-name": "get_me",
    },
    data: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "get_me",
        arguments: {},
        _meta: {
          "io.modelcontextprotocol/protocolVersion": PROTOCOL,
          "io.modelcontextprotocol/clientInfo": { name: "connected-apps-e2e", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    },
  });
  expect(called.status(), await called.text()).toBe(200);

  await page.goto("/settings/connected-apps");
  const entry = page.getByRole("listitem").filter({ hasText: "Status script" });
  await expect(entry.getByText("Access token")).toBeVisible();
  await expect(entry.getByText("Read", { exact: true })).toBeVisible();
  await expect(entry.getByText(/^Created .+ · Last used .+ · 1 tool call in the last 30 days$/)).toBeVisible();
  await expect(entry.getByRole("button", { name: "Revoke", exact: true })).toBeVisible();

  await entry.getByRole("button", { name: /^Status script/ }).click();
  const call = entry.getByRole("list", { name: "Tool calls" }).getByRole("listitem").filter({ hasText: "get_me" });
  await expect(call.getByText("Read", { exact: true })).toBeVisible();
});
