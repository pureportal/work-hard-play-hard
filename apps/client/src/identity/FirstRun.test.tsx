import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { App } from "../App";
import { createTestCorporateIdentity } from "../test-fixtures";

const apiMocks = vi.hoisted(() => ({ fetchSession: vi.fn(), fetchBootstrap: vi.fn() }));

vi.mock("../api", async (importOriginal) => ({
  ...await importOriginal<typeof import("../api")>(),
  fetchSession: apiMocks.fetchSession,
  fetchBootstrap: apiMocks.fetchBootstrap,
}));
vi.mock("../components/WorldCanvasLoader", () => ({ WorldCanvas: () => null, preloadWorldCanvas: () => undefined }));
vi.mock("../components/AuthWorldPreview", () => ({ AuthWorldPreview: () => null }));

const corporateIdentity = createTestCorporateIdentity();
const owner = { id: "owner", name: "Owner", email: "owner@example.com" };
const signInSettings = {
  registration: "closed", registrationDomains: [], methods: { passkey: true, password: true, emailCode: true, emailLink: true }, pureportal: false,
  configured: false, capabilities: { passkey: true, password: true, email: true }, required: [], mail: null, pureportalMode: "instance", pureportalAvailable: false, operatorProvidesLegal: true, operator: null,
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  apiMocks.fetchSession.mockReset();
  apiMocks.fetchBootstrap.mockReset();
  window.history.replaceState(null, "", "/");
});

it("creates the owner from the setup link, saves sign-in settings, then loads the office", async () => {
  window.history.replaceState(null, "", "/#token=setup-token");
  const requests: Array<{ method: string; path: string; body: unknown }> = [];
  let step: "owner" | "settings" | null = "owner";
  apiMocks.fetchSession
    .mockResolvedValueOnce({ user: null, member: false, setupRequired: true, organizationId: null, corporateIdentity })
    .mockResolvedValue({ user: owner, member: true, setupRequired: false, organizationId: "org", corporateIdentity });
  apiMocks.fetchBootstrap.mockReturnValue(new Promise(() => undefined));
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input instanceof Request ? input.url : input), window.location.origin).pathname;
    const method = init?.method ?? "GET";
    requests.push({ method, path, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (path === "/auth/config") {
      return Response.json({ appName: "Northstar", methods: { passkey: true, email: false, password: true }, usernames: false, emailLink: false,
        registration: "closed", rpId: "localhost", setup: step, operatorProvidesLegal: true, legal: null });
    }
    if (path === "/auth/setup") {
      step = "settings";
      return Response.json({ status: "signed_in" });
    }
    if (path === "/auth/settings" && method === "PUT") {
      step = null;
      return Response.json({ ...signInSettings, configured: true });
    }
    if (path === "/auth/settings") return Response.json(signInSettings);
    return Response.json({ error: "not_found" }, { status: 404 });
  }));

  const { container } = render(<App />);
  await screen.findByRole("button", { name: "Create account" });
  fireEvent.change(container.querySelector("input[name=email]")!, { target: { value: "owner@example.com" } });
  await act(async () => container.querySelector("form")!.requestSubmit());
  fireEvent.click(await screen.findByRole("radio", { name: "Only me and my household" }));
  fireEvent.click(screen.getByRole("button", { name: "Finish setup" }));

  await waitFor(() => expect(apiMocks.fetchBootstrap).toHaveBeenCalledOnce());
  expect(requests.find(({ path }) => path === "/auth/setup")?.body).toMatchObject({ token: "setup-token", email: "owner@example.com" });
  expect(requests.find(({ method, path }) => method === "PUT" && path === "/auth/settings")?.body).toMatchObject({ registration: "closed", operator: "household" });
  expect(window.location.hash).toBe("");
});
