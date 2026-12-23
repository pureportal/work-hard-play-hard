import { readFile } from "node:fs/promises";
import { expect, test } from "@pureportal/parity/playwright";
import { apiResponse, walkToBoard } from "./office";

const IMAGE = new URL("../src-tauri/icons/128x128.png", import.meta.url);

test("whiteboards are saved through API operations", async ({ page, baseURL }) => {
  const origin = new URL(baseURL!).origin;
  const signedIn = await page.request.post("/auth/password/sign-in", {
    headers: { origin },
    data: { login: "ines@alder.example.test", password: "password" },
  });
  expect(signedIn.ok()).toBe(true);
  await page.goto("/");
  await page.getByRole("button", { name: "Skip guide" }).click();
  await expect(page.getByRole("alertdialog")).toBeHidden();

  await walkToBoard(page, "Discovery", "ArrowUp");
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
