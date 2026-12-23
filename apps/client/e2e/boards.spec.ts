import { readFile } from "node:fs/promises";
import { expect, test } from "@pureportal/parity/playwright";
import type { Page, Response } from "@playwright/test";

const IMAGE = new URL("../src-tauri/icons/128x128.png", import.meta.url);

function apiResponse(page: Page, method: string, path: RegExp): Promise<Response> {
  return page.waitForResponse((response) =>
    response.request().method() === method && path.test(new URL(response.url()).pathname));
}

async function enterOffice(page: Page, origin: string, login: string): Promise<void> {
  await page.addLocatorHandler(page.getByRole("dialog", { name: "Daily bonus" }), async () => {
    await page.getByRole("button", { name: "Close daily bonus" }).click();
  });
  const signedIn = await page.request.post("/auth/password/sign-in", { headers: { origin }, data: { login, password: "password" } });
  expect(signedIn.ok()).toBe(true);
  await page.goto("/");
  await page.getByRole("button", { name: "Skip guide" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();
}

async function walkTo(page: Page, name: string, steps: [key: string, milliseconds: number][]): Promise<void> {
  const board = page.locator(".nearby-person-actions").filter({ hasText: name });
  await page.getByRole("application", { name: /office map/ }).focus();
  for (const [key, milliseconds] of steps) {
    await page.keyboard.down(key);
    await board.waitFor({ timeout: milliseconds }).catch(() => undefined);
    await page.keyboard.up(key);
  }
  await board.getByRole("button", { name: "Open board" }).click();
}

test("whiteboards are saved through API operations", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await enterOffice(page, origin, "ines@alder.example.test");
  await walkTo(page, "Discovery", [["ArrowUp", 4000]]);
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  const saved = apiResponse(page, "PATCH", /^\/api\/v1\/whiteboards\/[^/]+$/);
  await page.getByLabel("Notes", { exact: true }).fill("Two more interviews are booked.");
  expect((await saved).status()).toBe(200);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Canvas", exact: true }).click();
  await page.getByRole("button", { name: "Image", exact: true }).click();
  const uploaded = apiResponse(page, "POST", /^\/api\/v1\/whiteboards\/[^/]+\/images$/);
  const attached = apiResponse(page, "PATCH", /^\/api\/v1\/whiteboards\/[^/]+$/);
  await page.locator(".whiteboard-dialog input[type=file]").setInputFiles({ name: "sketch.png", mimeType: "image/png", buffer: await readFile(IMAGE) });
  expect((await uploaded).status()).toBe(201);
  expect((await attached).status()).toBe(200);
});

test("checklist items are saved through API operations", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  await enterOffice(page, origin, "omar@alder.example.test");
  await walkTo(page, "Kitchen", [["ArrowRight", 1000], ["ArrowLeft", 100], ["ArrowUp", 4000]]);
  const added = apiResponse(page, "POST", /^\/api\/v1\/checklists\/[^/]+\/items$/);
  await page.getByLabel("New item").fill("Descale the kettle");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  expect((await added).status()).toBe(201);

  const item = page.getByRole("checkbox", { name: "Descale the kettle" });
  const completed = apiResponse(page, "PATCH", /^\/api\/v1\/checklists\/[^/]+\/items\/[^/]+$/);
  await item.click();
  expect((await completed).status()).toBe(200);
  await expect(item).toBeChecked();

  const removed = apiResponse(page, "DELETE", /^\/api\/v1\/checklists\/[^/]+\/items\/[^/]+$/);
  await page.getByRole("button", { name: "Remove Descale the kettle" }).click();
  expect((await removed).status()).toBe(204);
  await expect(item).toBeHidden();
});
