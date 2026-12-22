import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";

type Application = Awaited<ReturnType<typeof createTestApplication>>;
type Auth = Application["identity"]["identity"]["auth"];

const applications: Application[] = [];
const provider = {
  template: "keycloak",
  issuer: "https://id.example.com/realms/northstar",
  clientId: "northstar",
  clientSecret: "provider-secret",
  newAccountRole: "guest",
} as const;

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
  vi.restoreAllMocks();
});

async function application(): Promise<Application> {
  const context = await createTestApplication({ fixture: true });
  applications.push(context);
  return context;
}

function api(context: Application, method: "GET" | "PUT" | "DELETE", path: string, cookie?: string, payload?: Record<string, unknown>) {
  const headers = authHeaders(cookie);
  if (!payload) delete headers["content-type"];
  return context.app.inject({ method, url: `/api/v1${path}`, headers, ...(payload ? { payload } : {}) });
}

function stubDiscovery(context: Application) {
  const { auth } = context.identity.identity;
  return vi.spyOn(auth, "saveInstanceConnection").mockImplementation(async (input) => {
    const { rows } = await auth.context.pool.query<{ id: string }>(
      `insert into auth_sso_connections (template, issuer, client_id, client_auth, jit_mode, default_role)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (template) where organization_id is null
       do update set issuer = excluded.issuer, client_id = excluded.client_id, jit_mode = excluded.jit_mode, default_role = excluded.default_role
       returning id::text`,
      [input.template, input.issuer, input.clientId, input.clientAuth, input.jitMode, input.defaultRole],
    );
    return { id: rows[0]!.id } as Awaited<ReturnType<Auth["saveInstanceConnection"]>>;
  });
}

async function expireStepUp(context: Application): Promise<void> {
  await context.identity.identity.auth.context.pool.query("update auth_sessions set auth_time = now() - interval '1 day'");
}

describe("sign-in connection API", () => {
  it("lets only the owner read the connection", async () => {
    const context = await application();

    expect((await api(context, "GET", "/sign-in-connections/current")).statusCode).toBe(401);
    expect((await api(context, "GET", "/sign-in-connections/current", await context.signIn("leo"))).statusCode).toBe(403);
    const missing = await api(context, "GET", "/sign-in-connections/current", await context.signIn("maya"));
    expect(missing.statusCode).toBe(404);
    expect(missing.headers["cache-control"]).toBe("no-store");
  });

  it("asks the owner to confirm it's them before changing sign-in", async () => {
    const context = await application();
    const cookie = await context.signIn("maya");
    const save = stubDiscovery(context);
    await expireStepUp(context);

    const saved = await api(context, "PUT", "/sign-in-connections/current", cookie, provider);
    const removed = await api(context, "DELETE", "/sign-in-connections/current", cookie);
    const methods = await api(context, "GET", "/step-up-methods", cookie);

    for (const response of [saved, removed]) {
      expect(response.statusCode).toBe(403);
      expect(response.json()).toMatchObject({ code: "forbidden", reason: "step_up_required" });
    }
    expect(save).not.toHaveBeenCalled();
    expect(methods.statusCode).toBe(200);
    expect(methods.json()).toEqual({ passkey: false, password: true, email: expect.any(Boolean) });
    expect((await api(context, "GET", "/step-up-methods")).statusCode).toBe(401);
  });

  it("validates, saves, reads and removes the provider", async () => {
    const context = await application();
    const cookie = await context.signIn("maya");
    const save = stubDiscovery(context);

    const invalid = await api(context, "PUT", "/sign-in-connections/current", cookie, { ...provider, issuer: "not a url" });
    const withoutSecret = await api(context, "PUT", "/sign-in-connections/current", cookie, { ...provider, clientSecret: null });
    const byAdmin = await api(context, "PUT", "/sign-in-connections/current", await context.signIn("leo"), provider);
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({ code: "invalid_input" });
    expect(withoutSecret.statusCode).toBe(422);
    expect(withoutSecret.json().errors).toEqual([expect.objectContaining({ path: "clientSecret" })]);
    expect(byAdmin.statusCode).toBe(403);
    expect(save).not.toHaveBeenCalled();

    const connection = { template: provider.template, issuer: provider.issuer, clientId: provider.clientId, newAccountRole: provider.newAccountRole };
    const saved = await api(context, "PUT", "/sign-in-connections/current", cookie, provider);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual(connection);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ clientAuth: "client_secret_post", clientSecret: "provider-secret", jitMode: "verified_domains", defaultRole: "guest" }));
    expect((await api(context, "GET", "/sign-in-connections/current", cookie)).json()).toEqual(connection);

    const kept = await api(context, "PUT", "/sign-in-connections/current", cookie, { ...provider, clientSecret: null, newAccountRole: null });
    expect(kept.statusCode).toBe(200);
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ clientSecret: null, jitMode: "off" }));
    expect((await api(context, "GET", "/sign-in-connections/current", cookie)).json()).toMatchObject({ newAccountRole: null });

    expect((await api(context, "DELETE", "/sign-in-connections/current", cookie)).statusCode).toBe(204);
    expect((await api(context, "GET", "/sign-in-connections/current", cookie)).statusCode).toBe(404);
    expect((await api(context, "DELETE", "/sign-in-connections/current", cookie)).statusCode).toBe(404);
  });

  it("reports a provider that cannot be reached", async () => {
    const context = await application();
    vi.spyOn(context.identity.identity.auth, "saveInstanceConnection").mockRejectedValueOnce(new Error("Discovery failed"));

    const response = await api(context, "PUT", "/sign-in-connections/current", await context.signIn("maya"), provider);

    expect(response.statusCode).toBe(422);
    expect(response.json()).toMatchObject({ code: "invalid_input", reason: "provider_unreachable" });
  });
});
