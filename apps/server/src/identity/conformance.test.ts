import { authChecks, createContext } from "@pureportal/conformance";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, it } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { TEST_ORIGIN } from "../testing/identity.js";

type TestApplication = Awaited<ReturnType<typeof createTestApplication>>;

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

describe.each([
  ["without email", false],
  ["with email", true],
])("kit conformance %s", (_label, email) => {
  let application: TestApplication;
  let context: ReturnType<typeof createContext>;

  beforeAll(async () => {
    application = await createTestApplication({
      database: new MemoryDatabase(),
      fixture: true,
      ...(email ? { mailer: { send: async () => undefined } } : {}),
    });
    context = createContext({
      url: TEST_ORIGIN,
      slug: "northstar",
      title: "Northstar",
      signIn: () => application.signIn("maya"),
      personalAccessToken: () => Promise.reject(new Error("Northstar has no personal access tokens")),
      fetch: (request) => inject(application.app, request),
    });
  });

  afterAll(async () => {
    await application.app.close();
  });

  for (const check of authChecks) {
    it(check.name, async (test) => {
      try {
        await check.run(context);
      } catch (error) {
        if (error instanceof Error && error.constructor.name === "SkipCheck") return test.skip(error.message);
        throw error;
      }
    });
  }
});
