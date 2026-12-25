import { createHmac } from "node:crypto";
import { expect, test, type APIRequestContext } from "@playwright/test";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

function totpCode(secret: string): string {
  const bits = [...secret.replace(/=+$/, "").toUpperCase()].map((character) => BASE32.indexOf(character).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g)!.map((byte) => Number.parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  const offset = digest[digest.length - 1]! & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function signIn(request: APIRequestContext, origin: string, login: string): Promise<void> {
  const signedIn = await request.post("/auth/password/sign-in", { headers: { origin }, data: { login, password: "password" } });
  expect(signedIn.ok(), await signedIn.text()).toBe(true);
}

test("an administrator removes an app a member connected to the office", async ({ browser, page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const member = await browser.newContext({ baseURL });
  try {
    await signIn(member.request, origin, "felix@alder.example.test");
    const created = await member.request.post("/api/v1/access-tokens", {
      headers: { origin },
      data: { name: "Nightly sync", scopes: ["mcp:read"], expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
    });
    expect(created.status(), await created.text()).toBe(201);
  } finally {
    await member.close();
  }

  await signIn(page.request, origin, "imani@alder.example.test");
  const enrolment = await page.request.post("/auth/totp", { headers: { origin }, data: {} });
  expect(enrolment.ok(), await enrolment.text()).toBe(true);
  const { secret } = await enrolment.json() as { secret: string };
  const confirmed = await page.request.post("/auth/totp/confirm", { headers: { origin }, data: { code: totpCode(secret) } });
  expect(confirmed.ok(), await confirmed.text()).toBe(true);
  const configured = await page.request.put("/auth/settings", { headers: { origin }, data: { operator: "household" } });
  expect(configured.ok(), await configured.text()).toBe(true);
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Daily bonus" }), async () => {
    await page.getByRole("button", { name: "Close daily bonus" }).click();
  });
  await page.addLocatorHandler(page.getByRole("button", { name: "Skip guide" }), (skip) => skip.click());

  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
  await page.getByRole("button", { name: "Server settings" }).click();
  await page.getByRole("tab", { name: "Connected apps" }).click();
  const app = page.getByRole("group", { name: "Nightly sync" });
  await expect(app).toContainText("Felix Weber");
  await expect(app).toContainText("Tool calls in the last 30 days: 0");
  await app.getByRole("button", { name: "Remove access" }).click();
  await app.getByRole("button", { name: "Remove access" }).click();
  await expect(app).toHaveCount(0);
});
