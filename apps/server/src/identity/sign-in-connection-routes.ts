import type { SignInConnection, SignInProviderTemplate } from "@workhard/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { clientInfo, sendFetchResponse, toFetchRequest } from "./fetch-bridge.js";
import type { Identity } from "./identity.js";
import type { Viewers } from "./viewers.js";

const TEMPLATES = ["entra", "google_workspace", "okta", "keycloak", "authentik", "generic"] as const satisfies readonly SignInProviderTemplate[];
const connectionSchema = z.object({
  template: z.enum(TEMPLATES),
  issuer: z.url().max(512),
  clientId: z.string().trim().min(1).max(256),
  clientSecret: z.string().min(1).max(1024).nullable(),
  newAccountRole: z.enum(["member", "guest"]).nullable(),
}).strict();

interface ConnectionRow {
  id: string;
  template: (typeof TEMPLATES)[number];
  issuer: string;
  client_id: string;
  jit_mode: string;
  default_role: string;
}

interface SignInConnectionOptions {
  identity: Identity;
  viewers: Viewers;
  pool: Pool;
  publicOrigin: string;
}

export function registerSignInConnectionRoutes(app: FastifyInstance, options: SignInConnectionOptions): void {
  const { identity, viewers, pool, publicOrigin } = options;

  const instanceConnection = async (): Promise<ConnectionRow | null> => {
    const { rows } = await pool.query<ConnectionRow>(
      "select id::text, template, issuer, client_id, jit_mode, default_role from auth_sso_connections where organization_id is null and template = any($1)",
      [[...TEMPLATES]],
    );
    return rows[0] ?? null;
  };

  const rejectNonOwner = async (request: FastifyRequest, reply: FastifyReply, confirm: boolean) => {
    reply.header("cache-control", "no-store");
    const viewer = await viewers.viewer(request);
    if (!viewer) return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to continue." });
    if (viewer.role !== "owner" || viewer.credential.kind !== "session") {
      return reply.code(403).send({ code: "FORBIDDEN", message: "Only the server owner can change sign-in." });
    }
    if (!confirm) return null;
    const signedIn = await identity.auth.signedIn(toFetchRequest(request, publicOrigin), clientInfo(request));
    if (!signedIn) return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to continue." });
    return signedIn.stepUpFresh ? null : sendFetchResponse(reply, await identity.auth.stepUpRequired(signedIn.user));
  };

  app.get("/v1/admin/sign-in-connection", async (request, reply) => {
    const rejected = await rejectNonOwner(request, reply, false);
    if (rejected) return rejected;
    const row = await instanceConnection();
    const connection: SignInConnection | null = row && {
      template: row.template,
      issuer: row.issuer,
      clientId: row.client_id,
      newAccountRole: row.jit_mode === "off" ? null : row.default_role as SignInConnection["newAccountRole"],
    };
    return { connection };
  });

  app.put("/v1/admin/sign-in-connection", async (request, reply) => {
    const parsed = connectionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ code: "SIGN_IN_CONNECTION_INVALID", message: "Check the provider settings." });
    const rejected = await rejectNonOwner(request, reply, true);
    if (rejected) return rejected;
    const data = parsed.data;
    const existing = await instanceConnection();
    if (!data.clientSecret && existing?.template !== data.template) {
      return reply.code(422).send({ code: "CLIENT_SECRET_REQUIRED", message: "Enter the client secret." });
    }
    try {
      const saved = await identity.auth.saveInstanceConnection({
        template: data.template,
        issuer: data.issuer,
        clientId: data.clientId,
        clientAuth: "client_secret_post",
        clientSecret: data.clientSecret,
        jitMode: data.newAccountRole ? "verified_domains" : "off",
        defaultRole: data.newAccountRole ?? "member",
        enforced: false,
      });
      await pool.query(
        "delete from auth_sso_connections where organization_id is null and id <> $1 and template = any($2)",
        [saved.id, [...TEMPLATES]],
      );
    } catch (error) {
      request.log.warn({ err: error }, "Sign-in provider discovery failed");
      return reply.code(422).send({ code: "SIGN_IN_PROVIDER_UNREACHABLE", message: "The provider could not be reached. Check the issuer URL." });
    }
    return { saved: true };
  });

  app.delete("/v1/admin/sign-in-connection", async (request, reply) => {
    const rejected = await rejectNonOwner(request, reply, true);
    if (rejected) return rejected;
    const existing = await instanceConnection();
    if (!existing) return reply.code(404).send({ code: "SIGN_IN_CONNECTION_NOT_FOUND", message: "No sign-in provider is connected." });
    await pool.query("delete from auth_sso_connections where id = $1", [existing.id]);
    return { removed: true };
  });
}
