import { createHash, randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createFirstOwner, createTestApplication } from "../testing/application.js";
import { issueRecoveryLink } from "./recovery-link.js";
import { APP_CLIENT_ID, createIdentity, readPurePortalIssuer } from "./identity.js";
import { Membership } from "./membership.js";
import pg from "pg";
import { authHeaders, signInWithPasskey, startEmailSignIn, TEST_ORIGIN } from "../testing/identity.js";
import { sentCode, startSmtpSink, type SmtpSink } from "../testing/smtp.js";

type TestApplication = Awaited<ReturnType<typeof createTestApplication>>;

const NATIVE_REDIRECT = "http://127.0.0.1:43110/callback";
const APP_RESOURCE = `${TEST_ORIGIN}/api/v1`;
const applications: TestApplication[] = [];

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

async function start(fixture: boolean): Promise<TestApplication> {
  const context = await createTestApplication({ database: new MemoryDatabase(), fixture });
  applications.push(context);
  return context;
}

function saveSignInSettings(context: TestApplication, cookie: string, patch: Record<string, unknown>) {
  return context.app.inject({ method: "PUT", url: "/auth/settings", headers: authHeaders(cookie), payload: patch });
}

async function setupStep(context: TestApplication, cookie?: string): Promise<string | null> {
  return (await context.app.inject({ url: "/auth/config", headers: authHeaders(cookie) })).json().setup;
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
  const verifier = randomBytes(32).toString("base64url");
  const authorize = await context.app.inject({
    url: `/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: APP_CLIENT_ID,
      redirect_uri: NATIVE_REDIRECT,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: "app",
      resource: APP_RESOURCE,
      state: "native-state",
    })}`,
    headers: { host: new URL(TEST_ORIGIN).host },
  });
  expect(authorize.statusCode).toBe(302);
  const consentPage = new URL(authorize.headers.location!, TEST_ORIGIN);
  expect(consentPage.pathname).toBe("/oauth/consent");
  const requestId = consentPage.searchParams.get("request")!;

  const consent = await context.app.inject({ url: `/api/v1/authorization-requests/${requestId}`, headers: authHeaders(cookie) });
  expect(consent.statusCode).toBe(200);
  expect(consent.json()).toMatchObject({ status: "ready", purpose: "first_party", trust: { kind: "desktop" } });
  const decision = await context.app.inject({
    method: "POST",
    url: `/api/v1/authorization-requests/${requestId}/decide`,
    headers: authHeaders(cookie),
    payload: { decision: "allow" },
  });
  expect(decision.statusCode).toBe(200);
  const callback = new URL(decision.json().location);
  expect(`${callback.origin}${callback.pathname}`).toBe(NATIVE_REDIRECT);
  expect(callback.searchParams.get("state")).toBe("native-state");

  const token = await context.app.inject({
    method: "POST",
    url: "/oauth/token",
    headers: { host: new URL(TEST_ORIGIN).host, "content-type": "application/x-www-form-urlencoded" },
    payload: form({
      grant_type: "authorization_code",
      client_id: APP_CLIENT_ID,
      redirect_uri: NATIVE_REDIRECT,
      code: callback.searchParams.get("code")!,
      code_verifier: verifier,
      resource: APP_RESOURCE,
    }),
  });
  expect(token.statusCode).toBe(200);
  return token.json() as { access_token: string; refresh_token: string };
}

describe("first run", () => {
  it("creates the owner, asks for sign-in settings, then opens the workspace", async () => {
    const context = await start(false);
    expect((await context.app.inject({ url: "/v1/session" })).json()).toMatchObject({ setupRequired: true, user: null, organizationId: null });
    expect(await setupStep(context)).toBe("owner");

    const cookie = await createFirstOwner(context, "owner@example.com");
    expect(await setupStep(context, cookie)).toBe("settings");
    expect((await context.app.inject({ url: "/v1/session", headers: { cookie } })).json()).toMatchObject({ setupRequired: true, member: true });
    expect((await context.app.inject({ url: "/v1/session" })).json().setupRequired).toBe(false);

    expect((await saveSignInSettings(context, cookie, { operator: "household", methods: { passkey: true, password: true } })).statusCode).toBe(200);
    expect(await setupStep(context, cookie)).toBeNull();
    const session = (await context.app.inject({ url: "/v1/session", headers: { cookie } })).json();
    expect(session).toMatchObject({ setupRequired: false, member: true, user: { email: "owner@example.com" } });
    expect(session.organizationId).toEqual(expect.any(String));
    expect(context.store.getMember(session.user.id)?.role).toBe("owner");
    expect(await organizationRole(context, session.user.id)).toBe("owner");
    expect(await context.identity.identity.auth.issueSetupToken()).toBeNull();
  });

  it("asks the owner of an already configured server who uses it, without holding up members", async () => {
    const database = new MemoryDatabase();
    const before = await createTestApplication({ database, fixture: true });
    const owner = await before.signIn("maya");
    expect((await saveSignInSettings(before, owner, { operator: "household", methods: { passkey: true, password: true } })).statusCode).toBe(200);
    await before.identity.identity.auth.context.pool.query("update auth_settings set operator = null");
    await before.app.close();

    const updated = await createTestApplication({ database });
    applications.push(updated);
    const [ownerCookie, memberCookie] = [await updated.signIn("maya"), await updated.signIn("jonas")];
    expect(await setupStep(updated, ownerCookie)).toBe("settings");
    expect(await setupStep(updated, memberCookie)).toBeNull();
    expect(await setupStep(updated)).toBeNull();
    expect((await updated.app.inject({ url: "/v1/session", headers: { cookie: memberCookie } })).json()).toMatchObject({ setupRequired: false, member: true });

    expect((await saveSignInSettings(updated, ownerCookie, { operator: "household" })).statusCode).toBe(200);
    expect(await setupStep(updated, ownerCookie)).toBeNull();
  });
});

describe("PurePortal sign-in", () => {
  it("uses the PurePortal account URL as the instance-mode issuer", async () => {
    const issuerFor = async (environment: NodeJS.ProcessEnv) => {
      const pool = new pg.Pool();
      try {
        const { auth } = createIdentity({
          pool,
          publicOrigin: TEST_ORIGIN,
          secret: "s".repeat(32),
          appName: "Northstar",
          theme: { logoUrl: null, accent: "#336699", foreground: "#172033", background: "#ffffff", radius: "8px", fontFamily: "Inter" },
          breachCheck: null,
          pureportalIssuer: readPurePortalIssuer(environment),
          membership: new Membership(pool),
        });
        return auth.context.pureportalClient;
      } finally {
        await pool.end();
      }
    };

    expect(await issuerFor({ PUREPORTAL_ACCOUNT_URL: "https://account.pureportal.test/" })).toEqual({ mode: "instance", issuer: "https://account.pureportal.test", brokered: [] });
    expect(await issuerFor({})).toEqual({ mode: "instance", issuer: "https://account.pureportal.io", brokered: [] });
  });
});

describe("registration", () => {
  let sink: SmtpSink;

  beforeEach(async () => {
    sink = await startSmtpSink();
  });

  afterEach(async () => {
    await sink.close();
  });

  const operator = {
    name: "Northstar Studio",
    address: "Example Street 1, 12345 Example",
    email: "office@northstar.studio",
    phone: null,
    details: null,
    terms: { url: "https://northstar.studio/terms" },
    privacy: { url: "https://northstar.studio/privacy" },
  };

  async function startWithRegistration(patch: Record<string, unknown>): Promise<TestApplication> {
    const context = await start(true);
    const owner = await context.signIn("maya");
    const saved = await saveSignInSettings(context, owner, { ...patch, smtp: { url: sink.url, from: "office@northstar.studio" } });
    expect(saved.statusCode).toBe(200);
    return context;
  }

  async function signUp(context: TestApplication, email: string): Promise<string | null> {
    const started = await startEmailSignIn(context.app, email);
    if (!sink.messages.some((message) => message.to.includes(email))) return null;
    const verified = await context.app.inject({
      method: "POST",
      url: "/auth/email/verify",
      headers: authHeaders(started.cookie),
      payload: { challengeId: started.challengeId, code: sentCode(sink, email) },
    });
    expect(verified.statusCode).toBe(200);
    return verified.cookies.map(({ name, value }) => `${name}=${value}`).join("; ");
  }

  async function accountExists(context: TestApplication, email: string): Promise<boolean> {
    const { rows } = await context.identity.identity.auth.context.pool.query("select 1 from users where email = $1", [email]);
    return rows.length > 0;
  }

  it("refuses a new email sign-up while registration is closed", async () => {
    const context = await startWithRegistration({ registration: "closed" });

    expect(await signUp(context, "new@example.com")).toBeNull();
    expect(await accountExists(context, "new@example.com")).toBe(false);
  });

  it("keeps registration closed until the operator is named", async () => {
    const context = await start(true);
    const refused = await saveSignInSettings(context, await context.signIn("maya"), { registration: "open" });

    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ error: "operator_required" });
  });

  it("admits only the listed domains and gives them the default role", async () => {
    const context = await startWithRegistration({ registration: "open", registrationDomains: ["Northstar.Studio"], operator });
    context.store.updateRegistrationSettings({ defaultRole: "guest" });

    expect(await signUp(context, "new@example.com")).toBeNull();
    expect(await accountExists(context, "new@example.com")).toBe(false);
    const cookie = await signUp(context, "new@northstar.studio");
    expect(cookie).not.toBeNull();
    const bootstrap = await context.app.inject({ url: "/v1/bootstrap", headers: { cookie: cookie! } });
    expect(bootstrap.statusCode).toBe(200);
    expect(bootstrap.json().members).toContainEqual(expect.objectContaining({ email: "new@northstar.studio", role: "guest" }));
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
    await context.identity.identity.auth.updateSettings({ registration: "closed" });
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

function getMe(context: TestApplication, token: string) {
  const protocol = "2026-07-28";
  return context.app.inject({
    method: "POST",
    url: "/mcp",
    headers: {
      authorization: `Bearer ${token}`,
      host: new URL(TEST_ORIGIN).host,
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": protocol,
      "mcp-method": "tools/call",
      "mcp-name": "get_me",
    },
    payload: {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/call",
      params: {
        name: "get_me",
        arguments: {},
        _meta: {
          "io.modelcontextprotocol/protocolVersion": protocol,
          "io.modelcontextprotocol/clientInfo": { name: "northstar-test", version: "1.0.0" },
          "io.modelcontextprotocol/clientCapabilities": {},
        },
      },
    },
  });
}

async function connectAgent(context: TestApplication, cookie: string, tenantId: string): Promise<string> {
  const host = { host: new URL(TEST_ORIGIN).host };
  const registered = await context.app.inject({
    method: "POST",
    url: "/oauth/register",
    headers: { ...host, "content-type": "application/json" },
    payload: { client_name: "Planning agent", redirect_uris: [NATIVE_REDIRECT], application_type: "native", token_endpoint_auth_method: "none" },
  });
  const { client_id: clientId } = registered.json() as { client_id: string };
  const verifier = randomBytes(32).toString("base64url");
  const authorize = await context.app.inject({
    url: `/oauth/authorize?${new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: NATIVE_REDIRECT,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
      code_challenge_method: "S256",
      scope: "mcp:read",
      resource: `${TEST_ORIGIN}/mcp`,
      state: "agent-state",
    })}`,
    headers: host,
  });
  const requestId = new URL(authorize.headers.location!, TEST_ORIGIN).searchParams.get("request")!;
  const decision = await context.app.inject({
    method: "POST",
    url: `/api/v1/authorization-requests/${requestId}/decide`,
    headers: authHeaders(cookie),
    payload: { decision: "allow", scopes: ["mcp:read"], tenantId },
  });
  const token = await context.app.inject({
    method: "POST",
    url: "/oauth/token",
    headers: { ...host, "content-type": "application/x-www-form-urlencoded" },
    payload: form({
      grant_type: "authorization_code",
      client_id: clientId,
      redirect_uri: NATIVE_REDIRECT,
      code: new URL(decision.json().location).searchParams.get("code")!,
      code_verifier: verifier,
      resource: `${TEST_ORIGIN}/mcp`,
    }),
  });
  return (token.json() as { access_token: string }).access_token;
}

describe("office connected apps", () => {
  it("lets administrators list and revoke every member's app and refuses members", async () => {
    const context = await start(true);
    const member = await context.signIn("jonas");
    const created = await context.app.inject({
      method: "POST",
      url: "/api/v1/access-tokens",
      headers: authHeaders(member),
      payload: { name: "Nightly sync", scopes: ["mcp:read"], expiresAt: new Date(Date.now() + 86_400_000).toISOString() },
    });
    expect(created.statusCode).toBe(201);
    const { token } = created.json() as { token: string };
    const { organizationId } = (await context.app.inject({ url: "/v1/session", headers: { cookie: member } })).json();
    const agentToken = await connectAgent(context, member, organizationId);
    expect((await getMe(context, agentToken)).json().result.isError).not.toBe(true);

    const owner = await signInWithPasskey(context.app, await context.signIn("maya"));
    const { rows } = await context.identity.identity.auth.context.pool.query<{ id: string }>(
      "select id from users where email = 'jonas@northstar.studio'",
    );
    const jonas = rows[0]!.id;
    const apps = `/auth/organizations/${organizationId}/connected-apps`;
    const listed = async () => {
      const response = await context.app.inject({ url: apps, headers: authHeaders(owner) });
      expect(response.statusCode).toBe(200);
      return (response.json() as { apps: { kind: string; id: string; name: string; toolCalls: number; member: { userId: string } }[] }).apps;
    };

    expect((await context.app.inject({ url: apps, headers: authHeaders(member) })).statusCode).toBe(403);
    const connected = await listed();
    expect(connected.map(({ kind, name, toolCalls, member: { userId } }) => ({ kind, name, toolCalls, userId })).sort((left, right) => left.kind.localeCompare(right.kind))).toEqual([
      { kind: "oauth", name: "Planning agent", toolCalls: 1, userId: jonas },
      { kind: "personal_access_token", name: "Nightly sync", toolCalls: 0, userId: jonas },
    ]);

    const appUrl = (app: { kind: string; id: string }) => `${apps}/${jonas}/${app.kind}/${app.id}`;
    expect((await context.app.inject({ method: "DELETE", url: appUrl(connected[0]!), headers: authHeaders(member) })).statusCode).toBe(403);
    const revoked = await Promise.all(connected.map((app) => context.app.inject({ method: "DELETE", url: appUrl(app), headers: authHeaders(owner) })));
    expect(revoked.map((response) => response.statusCode)).toEqual([204, 204]);
    expect((await getMe(context, token)).statusCode).toBe(401);
    expect((await getMe(context, agentToken)).statusCode).toBe(401);
    expect(await listed()).toEqual([]);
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
    expect((await context.app.inject({ url: "/api/v1/me", headers: bearer })).json()).toMatchObject({ id: "user-maya" });
    const mcp = await context.app.inject({
      method: "POST",
      url: "/mcp",
      headers: { ...bearer, host: new URL(TEST_ORIGIN).host, "content-type": "application/json", accept: "application/json, text/event-stream" },
      payload: { jsonrpc: "2.0", id: 1, method: "tools/list" },
    });
    expect(mcp.statusCode).toBe(401);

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

  it("revokes a removed member's app access after they signed out of the browser", async () => {
    const context = await start(true);
    const member = await context.signIn("jonas");
    const tokens = await authorizeNativeApp(context, member);
    const bearer = { authorization: `Bearer ${tokens.access_token}` };
    expect((await context.app.inject({ method: "POST", url: "/auth/sign-out", headers: authHeaders(member) })).statusCode).toBeLessThan(300);
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: bearer })).statusCode).toBe(200);

    const owner = await signInWithPasskey(context.app, await context.signIn("maya"));
    const { organizationId } = (await context.app.inject({ url: "/v1/session", headers: { cookie: owner } })).json();
    const { rows } = await context.identity.identity.auth.context.pool.query<{ id: string }>(
      "select id from users where email = 'jonas@northstar.studio'",
    );
    const removed = await context.app.inject({
      method: "DELETE",
      url: `/auth/organizations/${organizationId}/members/${rows[0]!.id}`,
      headers: authHeaders(owner),
    });
    expect(removed.statusCode).toBeLessThan(300);
    expect(await context.identity.identity.oauth.connectedApps(rows[0]!.id)).toEqual([]);
    expect((await context.app.inject({ url: "/v1/bootstrap", headers: bearer })).statusCode).toBe(401);
  });

  it("publishes authorization server metadata for the app origin", async () => {
    const context = await start(false);
    const metadata = await context.app.inject({ url: "/.well-known/oauth-authorization-server", headers: { host: new URL(TEST_ORIGIN).host } });
    expect(metadata.statusCode).toBe(200);
    expect(metadata.json()).toMatchObject({ issuer: TEST_ORIGIN, code_challenge_methods_supported: ["S256"] });
  });
});
