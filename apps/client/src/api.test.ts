import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, fetchMemberAccount, fetchSession, isConnectionError, removeCorporateLogo, updateCorporateIdentity, updateRegistrationSettings, uploadCorporateLogo } from "./api";

let online = true;

beforeEach(() => {
  online = true;
  Object.defineProperty(navigator, "onLine", {
    configurable: true,
    get: () => online,
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("client requests", () => {
  it("reads the signed-in session", async () => {
    const session = {
      setupRequired: false,
      user: { id: "user-one", name: "Person", email: "person@example.com" },
      member: true,
      organizationId: "organization-one",
      corporateIdentity: { applicationName: "Northstar", primaryColor: "#7357ff", secondaryColor: "#ff7a66", authenticationLayout: "split" },
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(session), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchSession()).resolves.toEqual(session);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/v1/session");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ credentials: "include" });
  });

  it("distinguishes an offline browser from an unreachable server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));

    online = false;
    await expect(fetchSession()).rejects.toMatchObject({
      name: "ConnectionError",
      message: "Connection unavailable.",
    });

    online = true;
    await expect(fetchSession()).rejects.toMatchObject({
      name: "ConnectionError",
      message: "Server could not be reached.",
    });
  });

  it("treats temporary gateway responses as recoverable connection failures", () => {
    expect(isConnectionError(new ApiError("Unavailable", 503))).toBe(true);
    expect(isConnectionError(new ApiError("Too many requests", 429))).toBe(false);
  });

  it("aborts a request that exceeds its deadline", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo | URL, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })));

    const expectation = expect(fetchSession()).rejects.toMatchObject({
      name: "ConnectionError",
      message: "Request timed out.",
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await expectation;
  });

  it("rejects malformed successful responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not json", { status: 200 })));

    await expect(fetchSession()).rejects.toThrow("Server returned an invalid response.");
  });

  it("looks up the account behind a member", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ userId: "account-one" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchMemberAccount("member/one")).resolves.toEqual({ userId: "account-one" });
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/v1/admin/members/member%2Fone/account");
  });

  it("replaces registration settings through the administrator endpoint", async () => {
    const settings = {
      enabled: true,
      invitationRequired: false,
      whitelistedDomains: ["example.com"],
      defaultRole: "guest" as const,
    };
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(settings), {
      status: 200,
      headers: { "content-type": "application/json" },
    }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(updateRegistrationSettings(settings)).resolves.toEqual(settings);
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/v1/admin/registration-settings");
    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({ method: "PUT" });
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual(settings);
  });

  it("updates corporate identity settings and logo through the canonical endpoints", async () => {
    const settings = {
      applicationName: "Acme Spaces",
      primaryColor: "#123abc",
      secondaryColor: "#f28c28",
      authenticationLayout: "centered" as const,
    };
    const withLogo = { ...settings, logoUrl: "/v1/branding/logo.webp?v=one" };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(settings), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(withLogo), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(settings), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const logo = new File([new Uint8Array([1, 2, 3])], "logo.png", { type: "image/png" });

    await expect(updateCorporateIdentity(settings)).resolves.toEqual(settings);
    await expect(uploadCorporateLogo(logo)).resolves.toEqual(withLogo);
    await expect(removeCorporateLogo()).resolves.toEqual(settings);

    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/v1/admin/corporate-identity");
    expect(JSON.parse(String(fetchMock.mock.calls[0]?.[1]?.body))).toEqual(settings);
    expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({ method: "PUT", body: logo });
    expect(String(fetchMock.mock.calls[1]?.[0])).toContain("/v1/admin/corporate-identity/logo");
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({ method: "DELETE" });
  });
});
