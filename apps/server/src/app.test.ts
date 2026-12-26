import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApplication } from "./testing/application.js";
import { authHeaders, signInWithPasskey } from "./testing/identity.js";
import { MemoryDatabase } from "./persistence/memory-database.js";

const applications: Awaited<ReturnType<typeof createTestApplication>>[] = [];

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
  vi.useRealTimers();
  vi.restoreAllMocks();
});

async function application() {
  const context = await createTestApplication({ database: new MemoryDatabase(), fixture: true });
  applications.push(context);
  return context;
}

async function loginCookie(
  context: Awaited<ReturnType<typeof createTestApplication>>,
  username = "maya",
): Promise<string> {
  return context.signIn(username);
}

function memberRoleChanger(context: Awaited<ReturnType<typeof createTestApplication>>) {
  return async (cookie: string, memberId: string, role: string) => {
    const organizationId = (await context.app.inject({ url: "/v1/session", headers: { cookie } })).json().organizationId as string;
    const userId = await context.identity.membership.userId(memberId);
    return context.app.inject({
      method: "PATCH",
      url: `/auth/organizations/${organizationId}/members/${userId}`,
      headers: authHeaders(cookie),
      payload: { role },
    });
  };
}

async function organizationRole(context: Awaited<ReturnType<typeof createTestApplication>>, memberId: string): Promise<string | undefined> {
  const { rows } = await context.identity.identity.auth.context.pool.query<{ role: string }>(
    "select m.role from organization_members m join member_accounts a on a.user_id = m.user_id where a.member_id = $1",
    [memberId],
  );
  return rows[0]?.role;
}

function api(context: Awaited<ReturnType<typeof createTestApplication>>, method: "GET" | "PUT", path: string, cookie?: string, payload?: Record<string, unknown>) {
  return context.app.inject({ method, url: `/api/v1${path}`, headers: authHeaders(cookie), ...(payload ? { payload } : {}) });
}

describe("registration administration", () => {
  it("lets server administrators manage the default role", async () => {
    const context = await application();
    const ownerCookie = await loginCookie(context);
    const adminCookie = await loginCookie(context, "leo");
    const memberCookie = await loginCookie(context, "jonas");
    const settings = { defaultRole: "guest" };

    const anonymous = await api(context, "GET", "/registration-settings");
    const forbidden = await api(context, "PUT", "/registration-settings", memberCookie, settings);
    const byAdmin = await api(context, "PUT", "/registration-settings", adminCookie, settings);
    const updated = await api(context, "PUT", "/registration-settings", ownerCookie, settings);
    const retrieved = await api(context, "GET", "/registration-settings", ownerCookie);
    const invalid = await api(context, "PUT", "/registration-settings", ownerCookie, { ...settings, whitelistedDomains: ["example.com"] });

    expect(anonymous.statusCode).toBe(401);
    expect(forbidden.statusCode).toBe(403);
    expect(byAdmin.statusCode).toBe(200);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({ defaultRole: "guest" });
    expect(retrieved.json()).toEqual(updated.json());
    expect(retrieved.headers["cache-control"]).toBe("no-store");
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({ code: "invalid_input" });
  });

  it("does not let administrators grant administrator roles through registration defaults", async () => {
    const context = await application();
    const settings = { defaultRole: "admin" };
    const rejected = await api(context, "PUT", "/registration-settings", await loginCookie(context, "leo"), settings);
    expect(rejected.statusCode).toBe(403);
    expect(context.store.getRegistrationSettings().defaultRole).not.toBe("admin");
    const approved = await api(context, "PUT", "/registration-settings", await loginCookie(context), settings);
    expect(approved.statusCode).toBe(200);
    expect(context.store.getRegistrationSettings().defaultRole).toBe("admin");
  });

  it("limits approval rates to administrators and persists valid percentages", async () => {
    const database = new MemoryDatabase();
    const context = await createTestApplication({ database, fixture: true });
    applications.push(context);
    const ownerCookie = await loginCookie(context);
    const memberCookie = await loginCookie(context, "jonas");
    const rates = { serverSettings: 0, building: 75, organisation: 100, funds: 25 };
    const anonymous = await api(context, "GET", "/approval-rates");
    const forbidden = await api(context, "PUT", "/approval-rates", memberCookie, rates);
    const invalid = await api(context, "PUT", "/approval-rates", ownerCookie, { ...rates, building: 101 });
    const saved = await api(context, "PUT", "/approval-rates", ownerCookie, rates);
    const retrieved = await api(context, "GET", "/approval-rates", ownerCookie);
    expect(anonymous.statusCode).toBe(401);
    expect(forbidden.statusCode).toBe(403);
    expect(invalid.statusCode).toBe(422);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual(rates);
    expect(retrieved.json()).toEqual(rates);
    expect(retrieved.headers["cache-control"]).toBe("no-store");
    expect((await database.loadWorkspaceState())?.store.publicEconomy.approvalRates).toEqual(rates);
  });

  it("removes the administration routes from /v1", async () => {
    const context = await application();
    const cookie = await loginCookie(context);
    for (const [method, url] of [["GET", "/v1/admin/registration-settings"], ["PUT", "/v1/admin/approval-rates"], ["PUT", "/v1/admin/corporate-identity"], ["DELETE", "/v1/admin/corporate-identity/logo"], ["PUT", "/v1/members/me/character"], ["POST", "/v1/conversations/conversation-team/images"], ["PUT", "/v1/admin/sign-in-connection"]] as const) {
      expect((await context.app.inject({ method, url, headers: authHeaders(cookie), payload: {} })).statusCode, url).toBe(404);
    }
  });
});

describe("application API", () => {
  it("rejects invalid client URLs and origins", async () => {
    await expect(createTestApplication({
      database: new MemoryDatabase(),
      clientUrl: "file:///northstar/index.html",
    })).rejects.toThrow("CLIENT_URL must be an HTTP or HTTPS URL");
    await expect(createTestApplication({
      database: new MemoryDatabase(),
      clientOrigins: ["https://northstar.example/preview"],
    })).rejects.toThrow("CLIENT_ORIGINS must contain HTTP or HTTPS origins");
  });

  it("accepts configured browser clients and rejects unknown origins", async () => {
    const context = await createTestApplication({
      database: new MemoryDatabase(),
      clientUrl: "https://northstar.example",
      clientOrigins: ["https://preview.northstar.example"],
    });
    applications.push(context);

    const preflight = await context.app.inject({
      method: "OPTIONS",
      url: "/v1/session",
      headers: {
        origin: "https://preview.northstar.example",
        "access-control-request-method": "GET",
      },
    });
    const rejected = await context.app.inject({
      method: "GET",
      url: "/v1/session",
      headers: { origin: "https://untrusted.example" },
    });

    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers["access-control-allow-origin"]).toBe("https://preview.northstar.example");
    expect(preflight.headers["access-control-allow-credentials"]).toBe("true");
    expect(rejected.statusCode).toBe(403);
    expect(rejected.json()).toMatchObject({ code: "ORIGIN_FORBIDDEN" });
  });

  it("tells the client where to measure usage once the operator set it up", async () => {
    const withoutAnalytics = await application();
    expect((await withoutAnalytics.app.inject({ url: "/v1/session" })).json()).toMatchObject({ analytics: null, legal: null });

    vi.stubEnv("ANALYTICS_PROVIDER", "mimorii");
    vi.stubEnv("ANALYTICS_URL", "/mimorii");
    vi.stubEnv("ANALYTICS_SITE", "mim_site_test");
    try {
      const measured = await application();
      expect((await measured.app.inject({ url: "/v1/session" })).json().analytics)
        .toEqual({ provider: "mimorii", url: "/mimorii", site: "mim_site_test" });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("accepts both loopback names for the local development client", async () => {
    const context = await createTestApplication({
      database: new MemoryDatabase(),
      clientUrl: "http://127.0.0.1:5173",
    });
    applications.push(context);

    for (const origin of ["http://127.0.0.1:5173", "http://localhost:5173"]) {
      const response = await context.app.inject({
        method: "GET",
        url: "/v1/session",
        headers: { origin },
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers["access-control-allow-origin"]).toBe(origin);
    }

    const rejected = await context.app.inject({
      method: "GET",
      url: "/v1/session",
      headers: { origin: "http://untrusted.example:5173" },
    });
    expect(rejected.statusCode).toBe(403);
  });

  it("does not allow the alternate loopback name in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      const context = await createTestApplication({
        database: new MemoryDatabase(),
        clientUrl: "http://127.0.0.1:5173",
      });
      applications.push(context);

      const rejected = await context.app.inject({
        method: "GET",
        url: "/v1/session",
        headers: { origin: "http://localhost:5173" },
      });
      expect(rejected.statusCode).toBe(403);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("serves the complete seeded workspace only to an authenticated member", async () => {
    const context = await application();
    const anonymous = await context.app.inject({ method: "GET", url: "/v1/bootstrap" });
    const cookie = await loginCookie(context);
    const response = await context.app.inject({
      method: "GET",
      url: "/v1/bootstrap",
      headers: { cookie },
    });
    const body = response.json();

    expect(anonymous.statusCode).toBe(401);
    expect(response.statusCode).toBe(200);
    expect(body.team.name).toBe("Team");
    expect(body.floors).toHaveLength(2);
    expect(body.members.length).toBeGreaterThan(5);
    expect(body.layouts[0].objects.length).toBeGreaterThan(10);
  });

  it("keeps floor geometry visible while hiding private conversations from ordinary members", async () => {
    const context = await application();
    const mayaCookie = await loginCookie(context);
    const jonasCookie = await loginCookie(context, "jonas");
    const maya = (await context.app.inject({ method: "GET", url: "/v1/bootstrap", headers: { cookie: mayaCookie } })).json();
    const jonas = (await context.app.inject({ method: "GET", url: "/v1/bootstrap", headers: { cookie: jonasCookie } })).json();

    expect(maya.layouts.flatMap((layout: { rooms: { id: string }[] }) => layout.rooms).some((room: { id: string }) => room.id === "room-quiet")).toBe(true);
    expect(jonas.layouts.flatMap((layout: { rooms: { id: string }[] }) => layout.rooms).some((room: { id: string }) => room.id === "room-quiet")).toBe(true);
    expect(jonas.conversations.some((conversation: { id: string }) => conversation.id === "conversation-leo")).toBe(false);
  });

  it("opens an idempotent direct conversation between any two members", async () => {
    const context = await application();
    const leoCookie = await loginCookie(context, "leo");
    const open = () => context.app.inject({
      method: "POST",
      url: "/api/v1/direct-conversations",
      headers: authHeaders(leoCookie),
      payload: { memberId: "user-jonas" },
    });
    const first = await open();
    const second = await open();

    expect(first.statusCode).toBe(201);
    expect(second.json().id).toBe(first.json().id);
    expect(first.json().participants.map((person: { id: string }) => person.id)).toEqual(["user-leo", "user-jonas"]);
    expect(context.store.getBootstrap("user-jonas").conversations).toContainEqual(expect.objectContaining({ id: first.json().id }));
    expect(context.store.getBootstrap("user-maya").conversations).not.toContainEqual(expect.objectContaining({ id: first.json().id }));
  });

  it("lets owners and admins manage server roles within their authority", async () => {
    const context = await application();
    const owner = await signInWithPasskey(context.app, await loginCookie(context));
    const admin = await signInWithPasskey(context.app, await loginCookie(context, "leo"));
    const changeRole = memberRoleChanger(context);
    const accountLookup = await context.app.inject({ url: "/v1/admin/members/user-jonas/account", headers: { cookie: admin } });

    expect(accountLookup.json()).toEqual({ userId: await context.identity.membership.userId("user-jonas") });
    expect((await changeRole(owner, "user-jonas", "member")).statusCode).toBe(204);
    expect((await changeRole(admin, "user-priya", "member")).statusCode).toBe(204);
    expect((await changeRole(admin, "user-priya", "admin")).statusCode).toBe(403);
    expect((await changeRole(owner, "user-priya", "owner")).statusCode).toBe(403);
    expect(context.store.getMember("user-priya")).toMatchObject({ role: "member", permissions: [] });
    expect(context.store.canManageMembers("user-jonas")).toBe(false);
    expect(await organizationRole(context, "user-priya")).toBe("member");
  });

  it("restricts administrator assignment to the owner", async () => {
    const context = await application();
    const owner = await signInWithPasskey(context.app, await loginCookie(context));
    const adminCookie = await loginCookie(context, "leo");
    const { organizationId } = (await context.app.inject({ url: "/v1/session", headers: { cookie: adminCookie } })).json();
    const adminInvite = await context.app.inject({
      method: "POST",
      url: `/auth/organizations/${organizationId}/invitations`,
      headers: authHeaders(adminCookie),
      payload: { email: "another-admin@example.com", role: "admin" },
    });
    const changeRole = memberRoleChanger(context);

    expect(adminInvite.statusCode).toBe(403);
    expect((await changeRole(owner, "user-jonas", "admin")).statusCode).toBe(204);
    expect(context.store.getMember("user-jonas")).toMatchObject({ role: "admin", permissions: ["manage_members"] });
    expect((await changeRole(owner, "user-maya", "member")).statusCode).toBe(403);
    expect(context.store.getMember("user-maya")?.role).toBe("owner");
    expect(await organizationRole(context, "user-jonas")).toBe("admin");
    const adminRemoval = await context.app.inject({
      method: "DELETE",
      url: `/auth/organizations/${organizationId}/members/${await context.identity.membership.userId("user-jonas")}`,
      headers: authHeaders(adminCookie),
    });
    expect(adminRemoval.statusCode).toBe(403);
    expect(context.store.getMember("user-jonas")?.role).toBe("admin");
  });

  it("rejects access changes from ordinary members", async () => {
    const context = await application();
    const cookie = await loginCookie(context, "jonas");
    const accountLookup = await context.app.inject({ url: "/v1/admin/members/user-leo/account", headers: { cookie } });

    expect(accountLookup.statusCode).toBe(403);
    expect((await memberRoleChanger(context)(cookie, "user-leo", "member")).statusCode).toBe(403);
  });
});
