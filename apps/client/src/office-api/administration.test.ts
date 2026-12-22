import { afterEach, describe, expect, it, vi } from "vitest";
import { removeLogo, updateRegistrationSettings, uploadLogo } from "./administration";
import { OfficeApiError } from "./client";
import { fetchSignInConnection, saveSignInConnection } from "./sign-in";

afterEach(() => {
  vi.unstubAllGlobals();
});

function respond(...responses: Response[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const response of responses) fetchMock.mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": status < 400 ? "application/json" : "application/problem+json" } });
}

describe("administration requests", () => {
  it("changes the default role through the API", async () => {
    const fetchMock = respond(json({ defaultRole: "guest" }));

    await expect(updateRegistrationSettings({ defaultRole: "guest" })).resolves.toEqual({ defaultRole: "guest" });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/v1\/registration-settings$/);
    expect(init).toMatchObject({ method: "PUT", credentials: "include" });
    expect(JSON.parse(new TextDecoder().decode(init?.body as ArrayBuffer))).toEqual({ defaultRole: "guest" });
  });

  it("uploads the logo as a form and removes it without a JSON body", async () => {
    const branding = { applicationName: "Acme", primaryColor: "#123abc", secondaryColor: "#f28c28", authenticationLayout: "split", logoUrl: "/v1/branding/logo.webp?v=one" };
    const fetchMock = respond(json(branding), new Response(null, { status: 204 }));
    const logo = new File([new Uint8Array([1, 2, 3])], "logo.png", { type: "image/png" });

    await expect(uploadLogo(logo)).resolves.toEqual(branding);
    await removeLogo();

    const [uploadUrl, upload] = fetchMock.mock.calls[0]!;
    expect(String(uploadUrl)).toMatch(/\/api\/v1\/logos\/current$/);
    expect(upload?.method).toBe("PUT");
    expect(new Headers(upload?.headers).get("content-type")).toMatch(/^multipart\/form-data; boundary=/);
    expect(new TextDecoder().decode(upload?.body as ArrayBuffer)).toMatch(/name="image".*\r\nContent-Type: image\/png/s);
    const [, remove] = fetchMock.mock.calls[1]!;
    expect(remove?.method).toBe("DELETE");
    expect(new Headers(remove?.headers).has("content-type")).toBe(false);
  });

  it("treats a missing sign-in provider as none and keeps the problem reason", async () => {
    respond(
      json({ code: "not_found", detail: "No sign-in provider is connected.", status: 404 }, 404),
      json({ code: "forbidden", detail: "Confirm it's you, then try again.", reason: "step_up_required", status: 403 }, 403),
    );

    await expect(fetchSignInConnection()).resolves.toBeNull();
    const rejected = saveSignInConnection({ template: "okta", issuer: "https://id.example.com", clientId: "northstar", clientSecret: "secret", newAccountRole: null });
    await expect(rejected).rejects.toBeInstanceOf(OfficeApiError);
    await expect(rejected).rejects.toMatchObject({ status: 403, reason: "step_up_required" });
  });
});
