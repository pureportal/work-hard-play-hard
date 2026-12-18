import type { ConformanceTarget, UserSlot } from "@pureportal/conformance";
import type { FastifyInstance } from "fastify";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "./application.js";
import { authHeaders, TEST_ORIGIN } from "./identity.js";
import { startSmtpSink, type SmtpSink } from "./smtp.js";

const USERS: Record<UserSlot, string> = { first: "maya", second: "leo" };
const DAY_MS = 86_400_000;

async function inject(app: FastifyInstance, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const body = request.body ? Buffer.from(await request.arrayBuffer()) : undefined;
  const response = await app.inject({
    method: request.method as "GET" | "POST" | "PUT" | "DELETE",
    url: url.pathname + url.search,
    headers: { ...Object.fromEntries(request.headers), host: request.headers.get("host") ?? url.host },
    ...(body ? { payload: body } : {}),
  });
  const headers = new Headers();
  for (const [name, value] of Object.entries(response.headers)) {
    for (const item of [value].flat()) if (item !== undefined) headers.append(name, String(item));
  }
  const empty = response.statusCode === 204 || response.statusCode === 304;
  return new Response(empty ? null : response.rawPayload, { status: response.statusCode, headers });
}

async function json<T>(response: { statusCode: number; body: string; json(): unknown }, url: string): Promise<T> {
  if (response.statusCode >= 300) throw new Error(`${url} returned ${response.statusCode}: ${response.body}`);
  return response.json() as T;
}

export interface NorthstarTarget {
  target: ConformanceTarget;
  close(): Promise<void>;
}

export async function northstarTarget({ email }: { email: boolean }): Promise<NorthstarTarget> {
  const application = await createTestApplication({ database: new MemoryDatabase(), fixture: true });
  const sink: SmtpSink | null = email ? await startSmtpSink() : null;
  if (sink) await application.identity.identity.auth.updateSettings({ smtp: { url: sink.url, from: "office@northstar.studio" } });
  const cookies = new Map<UserSlot, Promise<string>>();
  const cookie = (user: UserSlot) => {
    if (!cookies.has(user)) cookies.set(user, application.signIn(USERS[user]));
    return cookies.get(user)!;
  };
  const call = async <T>(user: UserSlot, method: "GET" | "POST", url: string, payload?: Record<string, unknown>) =>
    json<T>(await application.app.inject({ method, url, headers: authHeaders(await cookie(user)), ...(payload ? { payload } : {}) }), url);

  const target: ConformanceTarget = {
    url: TEST_ORIGIN,
    slug: "northstar",
    title: "Northstar",
    signIn: cookie,
    consent: async ({ location, user, scopes }) => {
      const requestId = location.searchParams.get("request") ?? "";
      const pending = await call<{ status: string; location?: string }>(user, "GET", `/api/v1/authorization-requests/${requestId}`);
      if (pending.status === "redirect") return new URL(pending.location!);
      const { organizationId } = await call<{ organizationId: string }>(user, "GET", "/v1/session");
      const decided = await call<{ location: string }>(user, "POST", `/api/v1/authorization-requests/${requestId}/decide`, {
        decision: "allow",
        scopes,
        tenantId: organizationId,
      });
      return new URL(decided.location);
    },
    personalAccessToken: async () => (await call<{ token: string }>("first", "POST", "/api/v1/access-tokens", {
      name: "Conformance",
      scopes: ["mcp:read", "mcp:write"],
      expiresAt: new Date(Date.now() + DAY_MS).toISOString(),
    })).token,
    fetch: (request) => inject(application.app, request),
  };

  return {
    target,
    close: async () => {
      await application.app.close();
      await sink?.close();
    },
  };
}
