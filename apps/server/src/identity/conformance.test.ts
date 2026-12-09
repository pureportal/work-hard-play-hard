import type { Mailer } from "@pureportal/auth";
import { authChecks, type ConformanceTarget } from "@pureportal/conformance";
import { conformanceSuite } from "@pureportal/conformance/vitest";
import type { FastifyInstance } from "fastify";
import { afterAll } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { TEST_ORIGIN } from "../testing/identity.js";

const applications: FastifyInstance[] = [];

afterAll(async () => {
  await Promise.all(applications.splice(0).map((app) => app.close()));
});

async function inject(app: FastifyInstance, request: Request): Promise<Response> {
  const url = new URL(request.url);
  const body = request.body ? Buffer.from(await request.arrayBuffer()) : undefined;
  const response = await app.inject({
    method: request.method as "GET" | "POST" | "PUT" | "DELETE",
    url: url.pathname + url.search,
    headers: { ...Object.fromEntries(request.headers), host: url.host },
    ...(body ? { payload: body } : {}),
  });
  const headers = new Headers();
  for (const [name, value] of Object.entries(response.headers)) {
    for (const item of [value].flat()) if (item !== undefined) headers.append(name, String(item));
  }
  const empty = response.statusCode === 204 || response.statusCode === 304;
  return new Response(empty ? null : response.rawPayload, { status: response.statusCode, headers });
}

async function northstar(mailer: Mailer | null): Promise<ConformanceTarget> {
  const application = await createTestApplication({ database: new MemoryDatabase(), fixture: true, ...(mailer ? { mailer } : {}) });
  applications.push(application.app);
  return {
    url: TEST_ORIGIN,
    slug: "northstar",
    title: "Northstar",
    signIn: () => application.signIn("maya"),
    personalAccessToken: () => Promise.reject(new Error("Northstar has no personal access tokens")),
    fetch: (request) => inject(application.app, request),
  };
}

conformanceSuite("kit conformance without email", () => northstar(null), authChecks);
conformanceSuite("kit conformance with email", () => northstar({ send: async () => undefined }), authChecks);
