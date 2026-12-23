import { readFile } from "node:fs/promises";
import { expect, test } from "@pureportal/parity/playwright";
import type { Page, Response } from "@playwright/test";

const IMAGE = new URL("../src-tauri/icons/32x32.png", import.meta.url);

function apiResponse(page: Page, method: string, path: RegExp): Promise<Response> {
  return page.waitForResponse((response) =>
    response.request().method() === method && path.test(new URL(response.url()).pathname));
}

test("settings, the avatar and chat images change through API operations", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Daily bonus" }), async () => {
    await page.getByRole("button", { name: "Close daily bonus" }).click();
  });
  const signedIn = await page.request.post("/auth/password/sign-in", {
    headers: { origin },
    data: { login: "rowan@alder.example.test", password: "password" },
  });
  expect(signedIn.ok()).toBe(true);
  const configured = await page.request.put("/auth/settings", { headers: { origin }, data: {} });
  expect(configured.ok()).toBe(true);
  await page.addLocatorHandler(page.getByRole("button", { name: "Skip guide" }), async (skip) => {
    await skip.click();
  });
  const image = { name: "diagram.png", mimeType: "image/png", buffer: await readFile(IMAGE) };

  await page.goto("/?conversation=conversation-team");
  const posted = apiResponse(page, "POST", /^\/api\/v1\/conversations\/conversation-team\/images$/);
  await page.locator(".message-composer input[type=file]").setInputFiles(image);
  expect((await posted).status()).toBe(201);
  await expect(page.locator(".chat-image img").last()).toBeVisible();

  await page.getByRole("button", { name: "Customize avatar", exact: true }).click();
  const fierce = page.getByRole("button", { name: "Fierce", exact: true });
  const face = await fierce.getAttribute("aria-pressed") === "true" ? page.getByRole("button", { name: "Calm", exact: true }) : fierce;
  await face.click();
  const use = page.getByRole("button", { name: "Use character", exact: true });
  await expect(use).toBeEnabled();
  const character = apiResponse(page, "PUT", /^\/api\/v1\/characters\/current$/);
  await use.click();
  expect((await character).status()).toBe(200);
  await expect(page.getByRole("dialog", { name: "Avatar" })).toBeHidden();

  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Server settings" }).click();
  await page.getByRole("tab", { name: "Approvals" }).click();
  const rate = page.getByRole("spinbutton", { name: "Funds" });
  await rate.fill(await rate.inputValue() === "40" ? "45" : "40");
  const rates = apiResponse(page, "PUT", /^\/api\/v1\/approval-rates$/);
  await page.getByRole("button", { name: "Save approval rates" }).click();
  expect((await rates).status()).toBe(200);

  await page.getByRole("tab", { name: "GitHub" }).click();
  await page.getByLabel("Client ID").fill("Iv1.northstar");
  await page.getByLabel("Client secret").fill("github-secret");
  await page.getByLabel("App slug").fill("northstar");
  const github = apiResponse(page, "PUT", /^\/api\/v1\/github-settings$/);
  await page.getByRole("button", { name: "Save GitHub" }).click();
  expect((await github).status()).toBe(200);

  const connection = apiResponse(page, "GET", /^\/api\/v1\/sign-in-connections\/current$/);
  await page.getByRole("tab", { name: "Sign-in" }).click();
  expect((await connection).status()).toBe(404);
  const provider = page.locator("form").filter({ has: page.getByLabel("Issuer URL") });
  await provider.getByLabel("Provider").selectOption("keycloak");
  await provider.getByLabel("Issuer URL").fill("https://id.invalid/realms/northstar");
  await provider.getByLabel("Client ID").fill("northstar");
  await provider.getByLabel("Client secret").fill("provider-secret");
  const saved = apiResponse(page, "PUT", /^\/api\/v1\/sign-in-connections\/current$/);
  await provider.getByRole("button", { name: "Save" }).click();
  expect((await saved).status()).toBe(422);
  await expect(provider.getByRole("alert")).toHaveText("The provider could not be reached. Check the issuer URL.");
});
