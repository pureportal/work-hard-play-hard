import { afterEach, describe, expect, it } from "vitest";
import { safeReturnTo } from "./IdentityRoutes";

function visit(returnTo: string) {
  window.history.replaceState(null, "", `/?${new URLSearchParams({ returnTo })}`);
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
});

describe("safeReturnTo", () => {
  it("keeps a same-origin path with its query and hash", () => {
    visit("/sign-in/consent?request=abc#top");
    expect(safeReturnTo()).toBe("/sign-in/consent?request=abc#top");
  });

  it.each([
    "//evil.example/path",
    "/\\evil.example/path",
    "https://evil.example/",
    "javascript:alert(1)",
    "/path\nwith-newline",
    `/${"a".repeat(2048)}`,
  ])("rejects %s", (returnTo) => {
    visit(returnTo);
    expect(safeReturnTo()).toBeNull();
  });

  it("is empty without a return path", () => {
    expect(safeReturnTo()).toBeNull();
  });
});
