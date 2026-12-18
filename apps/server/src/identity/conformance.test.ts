import { readFile } from "node:fs/promises";
import type { ToolSnapshot } from "@pureportal/catalog";
import { authChecks, CHECKS, conformanceClientDocuments } from "@pureportal/conformance";
import { conformanceSuite } from "@pureportal/conformance/vitest";
import { afterAll, vi } from "vitest";
import { northstarTarget, type NorthstarTarget } from "../testing/conformance-target.js";

const SNAPSHOT = new URL("../../../../openapi/northstar.tools.json", import.meta.url);
const CLIENT_PAGE_CHECKS = new Set(["the consent page refuses framing", "routes exist at their exact paths"]);
const SERVER_CHECKS = CHECKS.filter(({ name }) => !CLIENT_PAGE_CHECKS.has(name));

const { CLIENT_DOCUMENT, MISMATCHED_DOCUMENT } = vi.hoisted(() => ({
  CLIENT_DOCUMENT: "https://conformance.pureportal.test/oauth/client.json",
  MISMATCHED_DOCUMENT: "https://conformance.pureportal.test/oauth/mismatched.json",
}));

vi.mock("@pureportal/oauth", async (original) => {
  const oauth = await original<typeof import("@pureportal/oauth")>();
  const documents: Record<string, unknown> = conformanceClientDocuments(CLIENT_DOCUMENT, MISMATCHED_DOCUMENT);
  const guarded = oauth.guardedClientDocumentFetcher();
  return {
    ...oauth,
    createAuthorizationServer: (options: Parameters<typeof oauth.createAuthorizationServer>[0]) => oauth.createAuthorizationServer({
      ...options,
      fetchClientDocument: async (url) => {
        const document = documents[url];
        if (!document) return guarded(url);
        return {
          status: 200,
          headers: new Headers({ "content-type": "application/json", "cache-control": "max-age=300" }),
          body: new TextEncoder().encode(JSON.stringify(document)),
        };
      },
    }),
  };
});

const targets: NorthstarTarget[] = [];

afterAll(async () => {
  await Promise.all(targets.splice(0).map((target) => target.close()));
});

async function northstar(email: boolean) {
  const created = await northstarTarget({ email });
  targets.push(created);
  return created.target;
}

conformanceSuite("Northstar", async () => ({
  ...await northstar(true),
  clientMetadata: { valid: CLIENT_DOCUMENT, mismatched: MISMATCHED_DOCUMENT },
  snapshot: JSON.parse(await readFile(SNAPSHOT, "utf8")) as ToolSnapshot,
}), SERVER_CHECKS);
conformanceSuite("Northstar sign-in without email", () => northstar(false), authChecks);
