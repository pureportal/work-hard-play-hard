import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ACTION_PATH, IdentityRoute } from "./IdentityRoutes";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

it("sends an operator-recovered account to its security settings", async () => {
  window.history.replaceState(null, "", `${ACTION_PATH}#action=recover&token=recovery-token`);
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input instanceof Request ? input.url : input), window.location.origin).pathname;
    return Response.json(path === "/auth/setup/recover" ? { status: "signed_in" } : {}, { status: path === "/auth/setup/recover" ? 200 : 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const navigate = vi.fn();

  render(<IdentityRoute pathname={ACTION_PATH} navigate={navigate} />);

  await waitFor(() => expect(navigate).toHaveBeenCalledWith("/?security"));
  expect(navigate).toHaveBeenCalledOnce();
});
