import { implement } from "@orpc/server";
import { actorOf, ApiError, guard, type ApiContext } from "@pureportal/api";
import type { FastifyBaseLogger } from "fastify";
import type { Pool } from "pg";
import { SIGN_IN_TEMPLATES, signInContract } from "../api/contract/sign-in.js";
import type { Office } from "../api/office/office.js";
import type { Identity } from "./identity.js";

interface ConnectionRow {
  id: string;
  template: (typeof SIGN_IN_TEMPLATES)[number];
  issuer: string;
  client_id: string;
  jit_mode: string;
  default_role: "member" | "guest";
}

interface StepUpMethods {
  passkey: boolean;
  password: boolean;
  email: boolean;
}

export interface SignInConnectionOptions {
  identity: Identity;
  pool: Pool;
  publicOrigin: string;
  log: FastifyBaseLogger;
}

export function signInConnectionRouter(office: Office, { identity, pool, publicOrigin, log }: SignInConnectionOptions) {
  const signIn = implement(signInContract).$context<ApiContext>().use(guard);

  const instanceConnection = async (): Promise<ConnectionRow | null> => {
    const { rows } = await pool.query<ConnectionRow>(
      "select id::text, template, issuer, client_id, jit_mode, default_role from auth_sso_connections where organization_id is null and template = any($1)",
      [[...SIGN_IN_TEMPLATES]],
    );
    return rows[0] ?? null;
  };

  const signedIn = async (context: ApiContext) => {
    const session = await identity.auth.signedIn(new Request(publicOrigin, { headers: context.reqHeaders ?? new Headers() }), { ip: null, country: null });
    if (!session) throw new ApiError("unauthorized", "Sign in to continue.");
    return session;
  };

  const requireOwner = async (context: ApiContext) => {
    const memberId = await office.memberId(context);
    if (actorOf(context).via !== "session" || office.store.getMember(memberId)?.role !== "owner") {
      throw new ApiError("forbidden", "Only the server owner can change sign-in.");
    }
  };

  const requireConfirmedOwner = async (context: ApiContext) => {
    await requireOwner(context);
    if (!(await signedIn(context)).stepUpFresh) {
      throw new ApiError("forbidden", "Confirm it's you, then try again.", { reason: "step_up_required" });
    }
  };

  const present = (row: ConnectionRow) => ({
    template: row.template,
    issuer: row.issuer,
    clientId: row.client_id,
    newAccountRole: row.jit_mode === "off" ? null : row.default_role,
  });

  return implement(signInContract).$context<ApiContext>().router({
    getConnection: signIn.getConnection.handler(async ({ context }) => {
      await requireOwner(context);
      const row = await instanceConnection();
      if (!row) throw new ApiError("not_found", "No sign-in provider is connected.");
      return present(row);
    }),
    saveConnection: signIn.saveConnection.handler(async ({ input, context }) => {
      await requireConfirmedOwner(context);
      const existing = await instanceConnection();
      if (!input.clientSecret && existing?.template !== input.template) {
        throw new ApiError("invalid_input", "Enter the client secret.", { errors: [{ path: "clientSecret", message: "Enter the client secret." }] });
      }
      const saved = await identity.auth.saveInstanceConnection({
        template: input.template,
        issuer: input.issuer,
        clientId: input.clientId,
        clientAuth: "client_secret_post",
        clientSecret: input.clientSecret,
        jitMode: input.newAccountRole ? "verified_domains" : "off",
        defaultRole: input.newAccountRole ?? "member",
        enforced: false,
      }).catch((error: unknown) => {
        log.warn({ err: error }, "Sign-in provider discovery failed");
        throw new ApiError("invalid_input", "The provider could not be reached. Check the issuer URL.", { reason: "provider_unreachable" });
      });
      await pool.query(
        "delete from auth_sso_connections where organization_id is null and id <> $1 and template = any($2)",
        [saved.id, [...SIGN_IN_TEMPLATES]],
      );
      return { template: input.template, issuer: input.issuer, clientId: input.clientId, newAccountRole: input.newAccountRole };
    }),
    removeConnection: signIn.removeConnection.handler(async ({ context }) => {
      await requireConfirmedOwner(context);
      const existing = await instanceConnection();
      if (!existing) throw new ApiError("not_found", "No sign-in provider is connected.");
      await pool.query("delete from auth_sso_connections where id = $1", [existing.id]);
    }),
    stepUpMethods: signIn.stepUpMethods.handler(async ({ context }) => {
      await office.memberId(context);
      const { user } = await signedIn(context);
      const { methods } = await (await identity.auth.stepUpRequired(user)).json() as { methods: StepUpMethods };
      return methods;
    }),
  });
}
