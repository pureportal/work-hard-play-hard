import { hashPassword } from "@pureportal/auth";
import { VirtualAuthenticator } from "@pureportal/auth/testing";
import { solveChallenge, type Challenge } from "altcha-lib";
import { deriveKey } from "altcha-lib/algorithms/pbkdf2";
import type { Member } from "@workhard/shared";
import type { FastifyInstance, LightMyRequestResponse } from "fastify";
import pg from "pg";
import type { IdentitySettings } from "../identity/workspace-identity.js";
import { workerDatabase } from "./postgres-server.js";

export const TEST_PASSWORD = "glacier rivers whisper softly";
export const TEST_ORIGIN = "http://localhost:5173";
export const SESSION_COOKIE = "__Host-northstar_session";
const TEST_SECRET = "northstar-test-secret-with-at-least-32-bytes";
let passwordHash: Promise<string> | undefined;

function databaseUrl(database: string): string {
  const url = process.env.NORTHSTAR_TEST_POSTGRES_URL;
  if (!url) throw new Error("PostgreSQL global setup did not run");
  const target = new URL(url);
  target.pathname = `/${database}`;
  return target.href;
}

export async function resetTestDatabase(): Promise<string> {
  const database = workerDatabase(process.env.VITEST_POOL_ID);
  const client = new pg.Client({ connectionString: databaseUrl(database) });
  await client.connect();
  try {
    const { rows } = await client.query<{ tablename: string }>("select tablename from pg_tables where schemaname = 'public'");
    await client.query(`truncate ${rows.map(({ tablename }) => `"${tablename}"`).join(", ")} restart identity cascade`);
  } finally {
    await client.end();
  }
  return database;
}

export function testIdentitySettings(database: string): IdentitySettings {
  return { pool: new pg.Pool({ connectionString: databaseUrl(database), max: 4 }), secret: TEST_SECRET, breachCheck: null };
}

export async function createTestAccounts(database: string, members: Member[], organizationName: string): Promise<void> {
  passwordHash ??= hashPassword(TEST_PASSWORD);
  const hash = await passwordHash;
  const { pool } = testIdentitySettings(database);
  try {
    const organization = await pool.query<{ id: string }>("insert into organizations (name, slug) values ($1, 'northstar') returning id", [organizationName]);
    for (const member of members) {
      const user = await pool.query<{ id: string }>(
        "insert into users (email, email_verified_at, display_name) values ($1, now(), $2) returning id",
        [member.email.toLowerCase(), member.name],
      );
      const userId = user.rows[0]!.id;
      await pool.query("insert into auth_passwords (user_id, hash) values ($1, $2)", [userId, hash]);
      await pool.query("insert into member_accounts (member_id, user_id) values ($1, $2)", [member.id, userId]);
      await pool.query("insert into organization_members (organization_id, user_id, role) values ($1, $2, $3)", [organization.rows[0]!.id, userId, member.role]);
    }
  } finally {
    await pool.end();
  }
}

export function authHeaders(cookie?: string): Record<string, string> {
  return { host: new URL(TEST_ORIGIN).host, origin: TEST_ORIGIN, "content-type": "application/json", ...(cookie ? { cookie } : {}) };
}

export async function signIn(app: FastifyInstance, email: string, password = TEST_PASSWORD): Promise<string> {
  const response = await app.inject({ method: "POST", url: "/auth/password/sign-in", headers: authHeaders(), payload: { email, password } });
  if (response.statusCode !== 200) throw new Error(`Sign-in failed: ${response.statusCode} ${response.body}`);
  return cookiesFrom(response, "");
}

export async function startEmailSignIn(app: FastifyInstance, email: string): Promise<{ challengeId: string; cookie: string }> {
  const challenge = (await app.inject({ url: "/auth/proof-of-work", headers: authHeaders() })).json() as Challenge;
  const proofOfWork = { challenge, solution: await solveChallenge({ challenge, deriveKey }) };
  const response = await app.inject({ method: "POST", url: "/auth/email/start", headers: authHeaders(), payload: { email, proofOfWork } });
  if (response.statusCode !== 202) throw new Error(`Email start failed: ${response.statusCode} ${response.body}`);
  return { challengeId: response.json().challengeId, cookie: response.cookies.map(({ name, value }) => `${name}=${value}`).join("; ") };
}

export async function signInWithPasskey(app: FastifyInstance, cookie: string): Promise<string> {
  const authenticator = new VirtualAuthenticator(TEST_ORIGIN);
  const call = async (url: string, payload: unknown, current = cookie) => {
    const response = await app.inject({ method: "POST", url, headers: authHeaders(current), payload: payload as Record<string, unknown> });
    if (response.statusCode >= 300) throw new Error(`${url} failed: ${response.statusCode} ${response.body}`);
    return response;
  };
  const registration = await call("/auth/passkeys/options", {});
  await call("/auth/passkeys", { response: authenticator.create(registration.json()), name: "Test key" });
  const browser = browserCookie(cookie);
  const assertion = await call("/auth/passkey/options", {}, browser);
  const verified = await call("/auth/passkey/verify", { response: authenticator.get(assertion.json()) }, browser);
  return cookiesFrom(verified, browser);
}

function browserCookie(cookie: string): string {
  return cookie.split("; ").filter((entry) => !entry.startsWith(`${SESSION_COOKIE}=`)).join("; ");
}

function cookiesFrom(response: LightMyRequestResponse, current: string): string {
  if (!response.cookies.some((cookie) => cookie.name === SESSION_COOKIE)) throw new Error("Missing session cookie");
  const issued = new Map(current.split("; ").filter(Boolean).map((entry) => [entry.split("=")[0]!, entry]));
  for (const cookie of response.cookies) issued.set(cookie.name, `${cookie.name}=${cookie.value}`);
  return [...issued.values()].join("; ");
}
