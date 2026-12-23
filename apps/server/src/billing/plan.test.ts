import { afterEach, describe, expect, it } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { createTestBilling, memoryLicenceStorage, signTestLicence } from "../testing/billing.js";
import { authHeaders, signInWithPasskey } from "../testing/identity.js";

type TestApplication = Awaited<ReturnType<typeof createTestApplication>>;

const applications: TestApplication[] = [];
const identity = { applicationName: "Acme Spaces", primaryColor: "#123abc", secondaryColor: "#f28c28", authenticationLayout: "centered" };
const registration = { defaultRole: "member" };

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

async function start(options: Parameters<typeof createTestApplication>[0]): Promise<TestApplication> {
  const context = await createTestApplication({ fixture: true, ...options });
  applications.push(context);
  return context;
}

function signIn(context: TestApplication, identifier = "maya"): Promise<string> {
  return context.signIn(identifier);
}

async function invite(context: TestApplication, cookie: string, email: string) {
  const { organizationId } = (await context.app.inject({ url: "/v1/session", headers: { cookie } })).json();
  return context.app.inject({
    method: "POST",
    url: `/auth/organizations/${organizationId}/invitations`,
    headers: authHeaders(cookie),
    payload: { email, role: "member" },
  });
}

async function invitedEmails(context: TestApplication): Promise<string[]> {
  const { rows } = await context.identity.identity.auth.context.pool.query<{ email: string }>("select email from organization_invitations");
  return rows.map((row) => row.email);
}

function fakeHub(options: { intentStatus: "open" | "completed" }) {
  const calls: string[] = [];
  const fetch = async (request: Request) => {
    const url = new URL(request.url);
    calls.push(`${request.method} ${url.pathname}`);
    switch (`${request.method} ${url.pathname}`) {
      case "POST /api/v1/holders/register":
        return Response.json({ holderId: "hld_new", credential: "credential-1" }, { status: 201 });
      case "GET /api/v1/catalog/apps/northstar":
        return Response.json({
          slug: "northstar", name: "Northstar", holder: "installation", channels: ["web"], freeLimits: { members: 10 }, plans: [],
          web: { available: true, reason: null, vatExempt: true },
          offers: [
            { id: "northstar.pro.monthly.v1", plan: "pro", kind: "subscription", interval: "month", channel: "web", price: { amountMinor: 1900, currency: "EUR" }, seatPrice: null, product: null },
            { id: "northstar.pro.lifetime.v1", plan: "pro", kind: "one_time", interval: null, channel: "web", price: { amountMinor: 29000, currency: "EUR" }, seatPrice: null, product: null },
          ],
        });
      case "POST /api/v1/checkout-intents":
        return Response.json({ id: "ci_1", url: "https://account.pureportal.io/checkout/ci_1", status: "open", refusal: null, offerId: "northstar.pro.monthly.v1", expiresAt: new Date(Date.now() + 3_600_000).toISOString() }, { status: 201 });
      case "GET /api/v1/checkout-intents/ci_1":
        return Response.json({ id: "ci_1", url: "https://account.pureportal.io/checkout/ci_1", status: options.intentStatus, refusal: null, offerId: "northstar.pro.monthly.v1", expiresAt: new Date(Date.now() + 3_600_000).toISOString() });
      case "POST /api/v1/holders/hld_new/token":
        return Response.json({ token: signTestLicence("pro"), credential: "credential-2" });
      default:
        return Response.json({ code: "not_found", detail: "Unknown route" }, { status: 404 });
    }
  };
  return { calls, fetch };
}

describe("Northstar plan", () => {
  it("keeps a full office on Free and shows Upgrade only for adding members and paid settings", async () => {
    const context = await start({ billing: await createTestBilling({ plan: "free" }) });
    const cookie = await signIn(context);

    const plan = await context.app.inject({ url: "/api/v1/plans/current", headers: authHeaders(cookie) });
    expect(plan.json()).toEqual({ plan: "free", entitlements: [], limits: { members: 10 }, validUntil: null });
    expect(context.store.getMembers().length).toBeGreaterThan(10);
    expect((await context.app.inject({ method: "GET", url: "/v1/bootstrap", headers: { cookie } })).statusCode).toBe(200);

    const invited = await invite(context, cookie, "new@example.com");
    expect(invited.statusCode).toBe(403);
    expect(invited.json().error).toBe("member_limit_reached");
    for (const [url, payload] of [["/api/v1/branding-settings", identity], ["/api/v1/registration-settings", registration]] as const) {
      const response = await context.app.inject({ method: "PUT", url, headers: authHeaders(cookie), payload });
      expect(response.statusCode, url).toBe(403);
      expect(response.json()).toMatchObject({ code: "forbidden", reason: "upgrade_required" });
    }
    const spotify = await context.app.inject({ method: "PUT", url: "/api/v1/spotify-settings", headers: authHeaders(cookie), payload: { clientId: "", redirectUri: "" } });
    expect(spotify.statusCode).toBe(403);
    expect(spotify.json()).toMatchObject({ code: "forbidden", reason: "upgrade_required" });
  });

  it("keeps registration closed on Free while other sign-in settings stay editable", async () => {
    const context = await start({ billing: await createTestBilling({ plan: "free" }) });
    const cookie = await signIn(context);
    const save = (payload: Record<string, unknown>) => context.app.inject({ method: "PUT", url: "/auth/settings", headers: authHeaders(cookie), payload });

    const opened = await save({ registration: "open" });
    expect(opened.statusCode).toBe(403);
    expect(opened.json()).toEqual({ error: "settings_blocked", reason: "upgrade_required" });
    expect((await save({ registration: "closed", registrationDomains: ["example.com"] })).statusCode).toBe(403);
    expect((await save({ registration: "closed", registrationDomains: [], methods: { password: true } })).statusCode).toBe(200);
    expect((await context.identity.identity.auth.settings()).registration).toBe("closed");
  });

  it("unlocks members and settings with Pro", async () => {
    const context = await start({ billing: await createTestBilling({ plan: "pro" }) });
    const cookie = await signInWithPasskey(context.app, await signIn(context));

    expect((await context.app.inject({ url: "/api/v1/plans/current", headers: authHeaders(cookie) })).json()).toMatchObject({ plan: "pro", limits: { members: null } });
    expect((await invite(context, cookie, "new@example.com")).statusCode).toBe(201);
    expect((await context.app.inject({ method: "PUT", url: "/api/v1/branding-settings", headers: authHeaders(cookie), payload: identity })).statusCode).toBe(200);
    expect((await context.app.inject({ method: "PUT", url: "/api/v1/registration-settings", headers: authHeaders(cookie), payload: registration })).statusCode).toBe(200);
  });

  it("falls back to Free with the office data intact when the licence expires", async () => {
    const database = new MemoryDatabase();
    const pro = await start({ database, billing: await createTestBilling({ plan: "pro" }) });
    const proCookie = await signInWithPasskey(pro.app, await signIn(pro, "leo"));
    expect((await pro.app.inject({ method: "PUT", url: "/api/v1/branding-settings", headers: authHeaders(proCookie), payload: identity })).statusCode).toBe(200);
    expect((await invite(pro, proCookie, "new@example.com")).statusCode).toBe(201);
    await pro.app.close();
    applications.splice(applications.indexOf(pro), 1);

    const expired = await start({ database, billing: await createTestBilling({ plan: "pro", expiresAt: Date.now() - 3_600_000 }) });
    const cookie = await signIn(expired);

    expect((await expired.app.inject({ url: "/api/v1/plans/current", headers: authHeaders(cookie) })).json().plan).toBe("free");
    expect((await expired.app.inject({ method: "GET", url: "/v1/session" })).json().corporateIdentity).toMatchObject(identity);
    expect(await invitedEmails(expired)).toContain("new@example.com");
    expect((await expired.app.inject({ method: "PUT", url: "/api/v1/branding-settings", headers: authHeaders(cookie), payload: identity })).json()).toMatchObject({ reason: "upgrade_required" });
  });

  it("buys Pro through the hub checkout and refreshes the licence", async () => {
    const hub = fakeHub({ intentStatus: "completed" });
    const storage = memoryLicenceStorage();
    const context = await start({ billing: await createTestBilling({ plan: "free", storage, fetch: hub.fetch }) });
    const cookie = await signIn(context);

    const offers = await context.app.inject({ url: "/api/v1/plan-offers?channel=web", headers: authHeaders(cookie) });
    expect(offers.json()).toEqual({
      items: [
        { offerId: "northstar.pro.monthly.v1", plan: "pro", kind: "subscription", interval: "month", price: { amountMinor: 1900, currency: "EUR" } },
        { offerId: "northstar.pro.lifetime.v1", plan: "pro", kind: "one_time", interval: null, price: { amountMinor: 29000, currency: "EUR" } },
      ],
      nextCursor: null,
    });
    expect(hub.calls).not.toContain("POST /api/v1/holders/register");

    const checkout = await context.app.inject({ method: "POST", url: "/api/v1/plan-checkouts", headers: authHeaders(cookie), payload: { offerId: "northstar.pro.monthly.v1", channel: "web" } });
    expect(checkout.headers.location).toBe("/api/v1/plan-checkouts/ci_1");
    expect(checkout.json()).toEqual({ id: "ci_1", url: "https://account.pureportal.io/checkout/ci_1" });
    const status = await context.app.inject({ url: "/api/v1/plan-checkouts/ci_1", headers: authHeaders(cookie) });
    expect(status.json()).toEqual({ status: "completed" });

    expect(storage.value).toMatchObject({ holderId: "hld_new", credential: "credential-2" });
    expect((await context.app.inject({ url: "/api/v1/plans/current", headers: authHeaders(cookie) })).json().plan).toBe("pro");
    const admin = await signInWithPasskey(context.app, cookie);
    expect((await invite(context, admin, "new@example.com")).statusCode).toBe(201);
  });

  it("reports an unavailable hub only where a purchase is attempted", async () => {
    const context = await start({ billing: await createTestBilling({ plan: "free" }) });
    const cookie = await signIn(context);
    const member = await signIn(context, context.store.getMembers().find((candidate) => candidate.role === "member")!.email.split("@")[0]);

    expect((await context.app.inject({ url: "/api/v1/plans/current", headers: authHeaders(cookie) })).statusCode).toBe(200);
    const offers = await context.app.inject({ url: "/api/v1/plan-offers?channel=web", headers: authHeaders(cookie) });
    expect(offers.statusCode).toBe(503);
    expect(offers.json()).toMatchObject({ detail: "Payments are unavailable right now. Try again later.", reason: "payments_unavailable" });
    expect((await context.app.inject({ method: "POST", url: "/api/v1/plans/restore", headers: authHeaders(member) })).statusCode).toBe(403);
  });
});
