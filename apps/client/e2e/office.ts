import { expect, type Page, type Response } from "@playwright/test";

export function apiResponse(page: Page, method: string, path: RegExp): Promise<Response> {
  return page.waitForResponse((response) =>
    response.request().method() === method && path.test(new URL(response.url()).pathname));
}

export async function walkToBoard(page: Page, name: string, key: "ArrowUp" | "ArrowDown"): Promise<void> {
  const board = page.locator(".nearby-person-actions").filter({ hasText: name });
  await page.getByRole("application", { name: /office map/ }).focus();
  await page.keyboard.down(key);
  await expect(board).toBeVisible();
  await page.keyboard.up(key);
  await board.getByRole("button", { name: "Open board" }).click();
}
