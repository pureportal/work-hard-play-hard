import { createHash, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createFirstOwner, createTestApplication } from "../testing/application.js";
import { issueRecoveryLink } from "./recovery-link.js";
import { authHeaders, signInWithPasskey, TEST_ORIGIN } from "../testing/identity.js";

type TestApplication = Awaited<ReturnType<typeof createTestApplication>>;

const NATIVE_REDIRECT = "http://127.0.0.1:43110/callback";
const applications: TestApplication[] = [];

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

async function start(fixture: boolean): Promise<TestApplication> {
  const context = await createTestApplication({ database: new MemoryDatabase(), fixture });
  applications.push(context);
  return context;
}

async function createAccount(context: TestApplication, email: string) {
  const { rows } = await context.identity.identity.auth.context.pool.query<{ id: string }>(
    "insert into users (email, email_verified_at) values ($1, now()) returning id",
    [email],
  );
  const user = { id: rows[0]!.id, email, emailVerifiedAt: new Date(), displayName: null, locale: null, status: "active" as const };
  await context.identity.identity.auth.context.hooks.userCreated!(user);
  return user;
}

async function organizationRole(context: TestApplication, userId: string): Promise<string | undefined> {
  const { rows } = await context.identity.identity.auth.context.pool.query<{ role: string }>(
    "select role from organization_members where user_id = $1",
    [userId],
  );
  return rows[0]?.role;
}

function form(values: Record<string, string | string[]>): string {
  const body = new URLSearchParams();
  for (const [name, value] of Object.entries(values)) for (const item of [value].flat()) body.append(name, item);
  return body.toString();
}

async function authorizeNativeApp(context: TestApplication, cookie: string) {
  const registration = await context.app.inject({
    method: "POST",
    url: "/oauth/register",
    headers: authHeaders(),
    payload: { client_name: "Northstar", redirect_uris: [NATIVE_REDIRECT], application_type: "native" },
  });
  expect(registration.statusCode).toBe(201);
  const clientId = registration.json().client_id as string;
  const verifier = randomBytes(32).toString("base64url");
  const authorize = await context.app.inject({
    url: `/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: NATIVE_REDIRECT,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: "mcp:read mcp:write",
      resource: `${TEST_ORIGIN}/v1`,
      state: "native-state",
    })}`,
    headers: { host: new URL(TEST_ORIGIN).host },
  });
  expect(authorize.statusCode).toBe(302);
  const consentPage = new URL(authorize.headers.location!, TEST_ORIGIN);
  expect(consentPage.pathname).toBe("/sign-in/consent");
  const requestId = consentPage.searchParams.get("request")!;

  const consent = await context.app.inject({ url: `/v1/oauth/consent?request=${requestId}`, headers: { cookie } });
  expect(consent.statusCode).toBe(200);
  expect(consent.json()).toMatchObject({ status: "ready", view: { clientName: "Northstar" } });
  const decision = await context.app.inject({
    method: "POST",
    url: "/v1/oauth/consent",
    headers: { ...authHeaders(cookie), "content-type": "application/x-www-form-urlencoded" },
    payload: form({ request: requestId, csrf: consent.json().view.csrf, decision: "allow", scope: ["mcp:read", "mcp:write"] }),
  });
  expect(decision.statusCode).toBe(303);
  const callback = new URL(decision.headers.location!);
  expect(`${callback.origin}${callback.pathname}`).toBe(NATIVE_REDIRECT);
  expect(callback.searchParams.get("state")).toBe("native-state");

  const token = await context.app.inject({
    method: "POST",
    url: "/oauth/token",
    headers: { host: new URL(TEST_ORIGIN).host, "content-type": "application/x-www-form-urlencoded" },
    payload: form({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: NATIVE_REDIRECT,
      code: callback.searchParams.get("code")!,
      code_verifier: verifier,
      resource: `${TEST_ORIGIN}/v1`,
    }),
  });
  expect(token.statusCode).toBe(200);
  return token.json() as { access_token: string; refresh_token: string };
}

describe("first owner setup", () => {
  it("creates the owner and organisation from the one-time setup token", async () => {
    const context = await start(false);
    expect((await context.app.inject({ url: "/v1/session" })).json()).toMatchObject({ setupRequired: true, user: null, organizationId: null });

    const cookie = await createFirstOwner(context, "owner@example.com");
    const session = (await context.app.inject({ url: "/v1/session", headers: { cookie } })).json();
    expect(session).toMatchObject({ setupRequired: false, member: true, user: { email: "owner@example.com" } });
    expect(session.organizationId).toEqual(expect.any(String));
    expect(context.store.getMember(session.user.id)?.role).toBe("owner");
    expect(await organizationRole(context, session.user.id)).toBe("owner");
    expect(await context.identity.identity.auth.issueSetupToken()).toBeNull();
    expect((await context.app.inject({ url: "/v1/session" })).json().setupRequired).toBe(false);
  });
});

describe("registration policy", () => {
  it("adds new accounts only as the workspace registration settings allow", async () => {
    const context = await start(true);
    context.store.updateRegistrationSettings({ enabled: true, invitationRequired: true, whitelistedDomains: ["northstar.studio"], defaultRole: "guest" });
    const allowed = await createAccount(context, "new@northstar.studio");
    const outside = await createAccount(context, "new@example.com");
    expect(await organizationRole(context, allowed.id)).toBe("guest");
    expect(await organizationRole(context, outside.id)).toBeUndefined();

    context.store.updateRegistrationSettings({ enabled: false, invitationRequired: true, whitelistedDomains: ["northstar.studio"], defaultRole: "member" });
    const closed = await createAccount(context, "late@northstar.studio");
    expect(await organizationRole(context, closed.id)).toBeUndefined();
  });
});

describe("invitations", () => {
  it("keeps invitation roles within the inviter's authority", async () => {
    const context = await start(true);
    const { organizationId } = (await context.app.inject({ url: "/v1/session", headers: { cookie: await context.signIn("jonas") } })).json();
    const invite = (cookie: string, role: string) => context.app.inject({
      method: "POST",
      url: `/auth/organizations/${organizationId}/invitations`,
      headers: authHeaders(cookie),
      payload: { email: `${role}-invitee@example.com`, role },
    });

    expect((await invite(await context.signIn("jonas"), "guest")).json()).toEqual({ error: "forbidden" });
    expect((await invite(await context.signIn("leo"), "owner")).json()).toEqual({ error: "forbidden" });
    const owner = await signInWithPasskey(context.app, await context.signIn("maya"));
    expect((await invite(owner, "admin")).statusCode).toBe(201);
    const { rows } = await context.identity.identity.auth.context.pool.query<{ role: string }>(
      "select role from organization_invitations where email = 'admin-invitee@example.com'",
    );
    expect(rows).toEqual([{ role: "admin" }]);
  });
  it("creates the invited account from the shared link while registration is closed", async () => {
    const context = await start(true);
    context.store.updateRegistrationSettings({ enabled: false, invitationRequired: true, whitelistedDomains: [], defaultRole: "member" });
    const owner = await signInWithPasskey(context.app, await context.signIn("maya"));
    const { organizationId } = (await context.app.inject({ url: "/v1/session", headers: { cookie: owner } })).json();
    const invitation = await context.app.inject({
      method: "POST",
      url: `/auth/organizations/${organizationId}/invitations`,
      headers: authHeaders(owner),
      payload: { email: "guest@example.com", role: "guest" },
    });
    expect(invitation.statusCode).toBe(201);
    const token = new URLSearchParams(new URL(invitation.json().link as string).hash.slice(1)).get("token");

    const registered = await context.app.inject({
      method: "POST",
      url: "/auth/invitations/register",
      headers: authHeaders(),
      payload: { token, displayName: "Gabi", password: "a long invited passphrase" },
    });
    expect(registered.statusCode).toBe(200);
    const cookie = registered.cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
    const bootstrap = await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } });
    expect(bootstrap.statusCode).toBe(200);
    expect(bootstrap.json().members).toContainEqual(expect.objectContaining({ email: "guest@example.com", name: "Gabi", role: "guest" }));
  });
});

describe("account recovery", () => {
  it("signs an operator-recovered account into the workspace", async () => {
    const context = await start(true);
    const link = await issueRecoveryLink(context.identity.identity.auth, TEST_ORIGIN, "maya@northstar.studio");
    const { pathname, hash } = new URL(link!);
    const action = new URLSearchParams(hash.slice(1));
    expect(pathname).toBe("/sign-in/action");
    expect(action.get("action")).toBe("recover");
    const token = action.get("token");
    expect(await issueRecoveryLink(context.identity.identity.auth, TEST_ORIGIN, "nobody@northstar.studio")).toBeNull();
    const recovered = await context.app.inject({ method: "POST", url: "/auth/setup/recover", headers: authHeaders(), payload: { token } });
    expect(recovered.statusCode).toBe(200);
    const cookie = recovered.cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } })).json().currentUserId).toBe("user-maya");
    expect((await context.app.inject({ method: "POST", url: "/auth/setup/recover", headers: authHeaders(), payload: { token } })).statusCode).toBe(400);
  });
});

describe("account deletion", () => {
  it("keeps the owner account and removes a deleted member from the workspace", async () => {
    const context = await start(true);
    const deleteAccount = async (username: string) => context.app.inject({
      method: "DELETE",
      url: "/auth/account",
      headers: authHeaders(await context.signIn(username)),
    });

    const owner = await deleteAccount("maya");
    expect(owner.statusCode).toBe(409);
    expect(owner.json()).toMatchObject({ error: "deletion_blocked", reason: "owner" });
    expect(context.store.getMember("user-maya")).toBeDefined();
    expect((await deleteAccount("jonas")).statusCode).toBeLessThan(300);
    expect(context.store.getMember("user-jonas")).toBeUndefined();
  });
});

describe("native app authorization", () => {
  it("grants the app a bearer token through the system browser and revokes it with the password", async () => {
    const context = await start(true);
    const cookie = await context.signIn("maya");
    const tokens = await authorizeNativeApp(context, cookie);
    const bearer = { authorization: `Bearer ${tokens.access_token}` };

    const bootstrap = await context.app.inject({ url: "/v1/bootstrap", headers: bearer });
    expect(bootstrap.statusCode).toBe(200);
    expect(bootstrap.json().currentUserId).toBe("user-maya");
    expect((await context.app.inject({ url: "/v1/session", headers: bearer })).json()).toMatchObject({ member: true, user: { email: "maya@northstar.studio" } });
    expect((await context.app.inject({ method: "POST", url: "/v1/oauth/consent", headers: bearer, payload: "" })).statusCode).toBe(401);

    const changed = await context.app.inject({
      method: "PUT",
      url: "/auth/password",
      headers: authHeaders(cookie),
      payload: { password: "a different long passphrase" },
    });
    expect(changed.statusCode).toBe(204);
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: bearer })).statusCode).toBe(401);
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: { cookie } })).statusCode).toBe(200);
  });

  it("publishes authorization server metadata for the app origin", async () => {
    const context = await start(false);
    const metadata = await context.app.inject({ url: "/.well-known/oauth-authorization-server", headers: { host: new URL(TEST_ORIGIN).host } });
    expect(metadata.statusCode).toBe(200);
    expect(metadata.json()).toMatchObject({ issuer: TEST_ORIGIN, code_challenge_methods_supported: ["S256"] });
  });
});
