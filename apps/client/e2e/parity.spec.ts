import { createHash, randomBytes } from "node:crypto";
import { expect, test } from "@pureportal/parity/playwright";
import type { Page } from "@playwright/test";
import { apiResponse, walkToBoard } from "./office";

const REDIRECT_URI = "http://127.0.0.1:4489/callback";

async function authorizationLocation(page: Page, origin: string): Promise<string> {
  const registered = await page.request.post("/oauth/register", {
    headers: { origin },
    data: { client_name: "Parity check", application_type: "native", redirect_uris: [REDIRECT_URI], token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"] },
  });
  expect(registered.status()).toBe(201);
  const { client_id: clientId } = await registered.json() as { client_id: string };
  const verifier = randomBytes(32).toString("base64url");
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT_URI,
    scope: "mcp:read mcp:write",
    state: "parity",
    resource: `${origin}/mcp`,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  return `/oauth/authorize?${query}`;
}

test("the office and agent settings use only agent-reachable operations", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const signedIn = await page.request.post("/auth/password/sign-in", {
    headers: { origin },
    data: { login: "rowan@alder.example.test", password: "password" },
  });
  expect(signedIn.ok()).toBe(true);
  const configured = await page.request.put("/auth/settings", { headers: { origin }, data: { operator: "household" } });
  expect(configured.ok()).toBe(true);

  await page.goto("/");
  await page.getByRole("button", { name: "Skip guide" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
  const statusChanged = apiResponse(page, "PUT", /^\/api\/v1\/statuses\/current$/);
  await page.getByRole("combobox", { name: "Availability" }).selectOption("busy");
  expect((await statusChanged).status()).toBe(200);

  await walkToBoard(page, "Release checklist", "ArrowDown");
  const added = apiResponse(page, "POST", /^\/api\/v1\/checklists\/[^/]+\/items$/);
  await page.getByLabel("New item").fill("Announce the release");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  expect((await added).status()).toBe(201);
  const item = page.getByRole("checkbox", { name: "Announce the release" });
  const completed = apiResponse(page, "PATCH", /^\/api\/v1\/checklists\/[^/]+\/items\/[^/]+$/);
  await item.click();
  expect((await completed).status()).toBe(200);
  await expect(item).toBeChecked();
  const removed = apiResponse(page, "DELETE", /^\/api\/v1\/checklists\/[^/]+\/items\/[^/]+$/);
  await page.getByRole("button", { name: "Remove Announce the release" }).click();
  expect((await removed).status()).toBe(204);
  await expect(item).toBeHidden();
  await page.getByRole("button", { name: "Close board" }).click();

  await expect(page.getByRole("button", { name: "People", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Yuki Mori", exact: true }).hover();
  const opened = apiResponse(page, "POST", /^\/api\/v1\/direct-conversations$/);
  await page.getByRole("button", { name: "Message Yuki Mori" }).click();
  expect((await opened).status()).toBe(201);

  await page.goto("/?conversation=conversation-team");
  await page.getByRole("button", { name: "Close daily bonus" }).click();
  await page.getByPlaceholder("Message #Alder Works").fill("The parity check says hello");
  const posted = apiResponse(page, "POST", /^\/api\/v1\/conversations\/conversation-team\/messages$/);
  await page.getByRole("button", { name: "Send message" }).click();
  expect((await posted).status()).toBe(201);

  await page.route((url) => url.href.startsWith(REDIRECT_URI), (route) => route.fulfill({ contentType: "text/html", body: "" }));
  await page.goto(await authorizationLocation(page, origin));
  const decided = apiResponse(page, "POST", /^\/api\/v1\/authorization-requests\/[^/]+\/decide$/);
  await page.getByRole("button", { name: "Connect" }).click();
  expect((await decided).status()).toBe(200);
  await page.waitForURL((url) => url.href.startsWith(REDIRECT_URI));

  await page.goto("/settings/access-tokens");
  await expect(page.getByRole("heading", { name: "Agents and integrations" })).toBeVisible();
  await expect(page.getByText("Parity check")).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Parity token");
  const created = apiResponse(page, "POST", /^\/api\/v1\/access-tokens$/);
  await page.getByRole("button", { name: "Create token" }).click();
  expect((await created).status()).toBe(201);
  await page.getByRole("button", { name: "Done" }).click();

  const revoked = apiResponse(page, "DELETE", /^\/api\/v1\/connected-apps\/[^/]+$/);
  await page.getByRole("button", { name: "Revoke", exact: true }).first().click();
  await page.getByRole("button", { name: /^Revoke / }).click();
  expect((await revoked).status()).toBe(204);

  await page.getByLabel("URL", { exact: true }).fill("https://hooks.invalid/northstar");
  await page.getByLabel("northstar.message.posted").check();
  const subscribed = apiResponse(page, "POST", /^\/api\/v1\/webhook-subscriptions$/);
  await page.getByRole("button", { name: "Add webhook" }).click();
  expect((await subscribed).status()).toBe(201);
});
