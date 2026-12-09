import { afterEach, describe, expect, it, vi } from "vitest";
import { createTestApplication } from "./testing/application.js";
import { authHeaders } from "./testing/identity.js";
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

async function organizationRole(context: Awaited<ReturnType<typeof createTestApplication>>, memberId: string): Promise<string | undefined> {
  const { rows } = await context.identity.identity.auth.context.pool.query<{ role: string }>(
    "select m.role from organization_members m join member_accounts a on a.user_id = m.user_id where a.member_id = $1",
    [memberId],
  );
  return rows[0]?.role;
}

describe("registration administration", () => {
  it("lets server administrators manage registration settings", async () => {
    const context = await application();
    const ownerCookie = await loginCookie(context);
    const adminCookie = await loginCookie(context, "leo");
    const settings = {
      enabled: true,
      invitationRequired: true,
      whitelistedDomains: [" Example.COM "],
      defaultRole: "guest",
    };

    const anonymous = await context.app.inject({
      method: "GET",
      url: "/v1/admin/registration-settings",
    });
    const forbidden = await context.app.inject({
      method: "PUT",
      url: "/v1/admin/registration-settings",
      headers: { cookie: adminCookie },
      payload: settings,
    });
    const updated = await context.app.inject({
      method: "PUT",
      url: "/v1/admin/registration-settings",
      headers: { cookie: ownerCookie },
      payload: settings,
    });
    const retrieved = await context.app.inject({
      method: "GET",
      url: "/v1/admin/registration-settings",
      headers: { cookie: ownerCookie },
    });
    const invalid = await context.app.inject({
      method: "PUT",
      url: "/v1/admin/registration-settings",
      headers: { cookie: ownerCookie },
      payload: { ...settings, whitelistedDomains: ["example.com", "EXAMPLE.COM"] },
    });
    const ownerBootstrap = await context.app.inject({
      method: "GET",
      url: "/v1/bootstrap",
      headers: { cookie: ownerCookie },
    });
    const adminBootstrap = await context.app.inject({
      method: "GET",
      url: "/v1/bootstrap",
      headers: { cookie: adminCookie },
    });

    expect(anonymous.statusCode).toBe(401);
    expect(forbidden.statusCode).toBe(200);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({
      enabled: true,
      invitationRequired: true,
      whitelistedDomains: ["example.com"],
      defaultRole: "guest",
    });
    expect(retrieved.json()).toEqual(updated.json());
    expect(retrieved.headers["cache-control"]).toBe("no-store");
    expect(invalid.statusCode).toBe(400);
    expect(ownerBootstrap.json().registrationSettings).toEqual(updated.json());
    expect(adminBootstrap.json().registrationSettings).toEqual(updated.json());
  });

  it("does not let administrators grant administrator roles through registration defaults", async () => {
    const context = await application();
    const settings = { ...context.store.getRegistrationSettings(), defaultRole: "admin" };
    const rejected = await context.app.inject({ method: "PUT", url: "/v1/admin/registration-settings",
      headers: { cookie: await loginCookie(context, "leo") }, payload: settings });
    expect(rejected.statusCode).toBe(403);
    expect(context.store.getRegistrationSettings().defaultRole).not.toBe("admin");
    const approved = await context.app.inject({ method: "PUT", url: "/v1/admin/registration-settings",
      headers: { cookie: await loginCookie(context) }, payload: settings });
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
    const anonymous = await context.app.inject({ method: "GET", url: "/v1/admin/approval-rates" });
    const forbidden = await context.app.inject({ method: "PUT", url: "/v1/admin/approval-rates", headers: { cookie: memberCookie }, payload: rates });
    const invalid = await context.app.inject({ method: "PUT", url: "/v1/admin/approval-rates", headers: { cookie: ownerCookie }, payload: { ...rates, building: 101 } });
    const saved = await context.app.inject({ method: "PUT", url: "/v1/admin/approval-rates", headers: { cookie: ownerCookie }, payload: rates });
    const retrieved = await context.app.inject({ method: "GET", url: "/v1/admin/approval-rates", headers: { cookie: ownerCookie } });
    expect(anonymous.statusCode).toBe(401);
    expect(forbidden.statusCode).toBe(403);
    expect(invalid.statusCode).toBe(400);
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual(rates);
    expect(retrieved.json()).toEqual(rates);
    expect(retrieved.headers["cache-control"]).toBe("no-store");
    expect((await database.loadWorkspaceState())?.store.publicEconomy.approvalRates).toEqual(rates);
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
    const first = await context.app.inject({
      method: "POST",
      url: "/v1/conversations/direct",
      headers: { cookie: leoCookie },
      payload: { targetUserId: "user-jonas" },
    });
    const second = await context.app.inject({
      method: "POST",
      url: "/v1/conversations/direct",
      headers: { cookie: leoCookie },
      payload: { targetUserId: "user-jonas" },
    });

    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json().id).toBe(first.json().id);
    expect(first.json().participantIds).toEqual(["user-leo", "user-jonas"]);
    expect(context.store.getBootstrap("user-jonas").conversations).toContainEqual(expect.objectContaining({ id: first.json().id }));
    expect(context.store.getBootstrap("user-maya").conversations).not.toContainEqual(expect.objectContaining({ id: first.json().id }));
  });

  it("uploads authenticated chat images and keeps direct-chat images private", async () => {
    const context = await application();
    const mayaCookie = await loginCookie(context);
    const jonasCookie = await loginCookie(context, "jonas");
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const upload = await context.app.inject({
      method: "POST",
      url: "/v1/conversations/conversation-leo/images",
      headers: {
        cookie: mayaCookie,
        "content-type": "image/png",
        "x-file-name": encodeURIComponent("diagram.png"),
      },
      payload: png,
    });

    expect(upload.statusCode).toBe(201);
    expect(upload.json()).toMatchObject({
      body: "",
      attachments: [{ type: "image", name: "diagram.png", mimeType: "image/png", size: png.length }],
    });
    const imageUrl = upload.json().attachments[0].url as string;
    const participantImage = await context.app.inject({ method: "GET", url: imageUrl, headers: { cookie: mayaCookie } });
    const outsiderImage = await context.app.inject({ method: "GET", url: imageUrl, headers: { cookie: jonasCookie } });
    expect(participantImage.statusCode).toBe(200);
    expect(participantImage.headers["content-type"]).toBe("image/png");
    expect(participantImage.rawPayload).toEqual(png);
    expect(outsiderImage.statusCode).toBe(404);
  });

  it("rejects an image whose declared type does not match its contents", async () => {
    const context = await application();
    const cookie = await loginCookie(context);
    const response = await context.app.inject({
      method: "POST",
      url: "/v1/conversations/conversation-team/images",
      headers: { cookie, "content-type": "image/png" },
      payload: Buffer.from("not-an-image"),
    });

    expect(response.statusCode).toBe(415);
  });

  it("does not mutate the workspace through a different team path", async () => {
    const context = await application();
    const cookie = await loginCookie(context);
    const response = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team-other/members/user-jonas",
      headers: { cookie },
      payload: { role: "guest" },
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ code: "TEAM_NOT_FOUND" });
    expect(context.store.getMember("user-jonas")?.role).toBe("member");
  });

  it("lets owners and admins manage server roles within their authority", async () => {
    const context = await application();
    const ownerCookie = await loginCookie(context);
    const adminCookie = await loginCookie(context, "leo");
    const ownerGrant = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team/members/user-jonas",
      headers: { cookie: ownerCookie },
      payload: { role: "member" },
    });
    const adminGrant = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team/members/user-priya",
      headers: { cookie: adminCookie },
      payload: { role: "member" },
    });
    const adminPromotion = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team/members/user-priya",
      headers: { cookie: adminCookie },
      payload: { role: "admin" },
    });
    const invalidGuestPermission = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team/members/user-priya",
      headers: { cookie: ownerCookie },
      payload: { role: "guest", permissions: ["build"] },
    });

    expect(ownerGrant.statusCode).toBe(200);
    expect(ownerGrant.json()).toMatchObject({ role: "member", permissions: [] });
    expect(adminGrant.statusCode).toBe(200);
    expect(adminGrant.json()).toMatchObject({ role: "member", permissions: [] });
    expect(adminPromotion.statusCode).toBe(403);
    expect(invalidGuestPermission.statusCode).toBe(400);
    expect(context.store.canInspectRoomAccess("user-jonas")).toBe(false);
    expect(context.store.canManageMembers("user-jonas")).toBe(false);
    expect(await organizationRole(context, "user-priya")).toBe("member");
  });

  it("restricts administrator assignment to the owner", async () => {
    const context = await application();
    const ownerCookie = await loginCookie(context);
    const adminCookie = await loginCookie(context, "leo");
    const { organizationId } = (await context.app.inject({ url: "/v1/session", headers: { cookie: adminCookie } })).json();
    const adminInvite = await context.app.inject({
      method: "POST",
      url: `/auth/organizations/${organizationId}/invitations`,
      headers: authHeaders(adminCookie),
      payload: { email: "another-admin@example.com", role: "admin" },
    });
    const ownerPromotion = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team/members/user-jonas",
      headers: { cookie: ownerCookie },
      payload: { role: "admin" },
    });
    const ownerDemotion = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team/members/user-maya",
      headers: { cookie: ownerCookie },
      payload: { role: "member" },
    });

    expect(adminInvite.statusCode).toBe(403);
    expect(ownerPromotion.statusCode).toBe(200);
    expect(ownerPromotion.json()).toMatchObject({
      role: "admin",
      permissions: ["manage_members"],
    });
    expect(ownerDemotion.statusCode).toBe(403);
    expect(context.store.getMember("user-maya")?.role).toBe("owner");
    expect(await organizationRole(context, "user-jonas")).toBe("admin");
  });

  it("rejects access changes from ordinary members", async () => {
    const context = await application();
    const cookie = await loginCookie(context, "jonas");
    const response = await context.app.inject({
      method: "PATCH",
      url: "/v1/teams/team/members/user-leo",
      headers: { cookie },
      payload: { role: "member" },
    });

    expect(response.statusCode).toBe(403);
  });
});
