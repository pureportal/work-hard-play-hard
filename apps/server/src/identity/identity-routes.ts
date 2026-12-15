import { normalizeEmailDomain, type MemberRole } from "@workhard/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { WorkspaceStore } from "../store.js";
import { clientInfo, sendFetchResponse, toFetchRequest } from "./fetch-bridge.js";
import type { Identity } from "./identity.js";
import type { Membership } from "./membership.js";
import type { Viewer, Viewers } from "./viewers.js";

const INVITATION_PATH = /^\/auth\/organizations\/[^/]+\/invitations\/?$/;
const MEMBER_PATH = /^\/auth\/organizations\/[^/]+\/members\/([^/]+)\/?$/;
const PASSWORD_PATH = /^\/auth\/password\/?$/;
const SETTINGS_PATH = /^\/auth\/settings\/?$/;
const roleSchema = z.object({ role: z.enum(["admin", "member", "guest"]) });
const registrationPatchSchema = z.object({
  registration: z.enum(["open", "closed"]).optional(),
  registrationDomains: z.array(z.string()).optional(),
});

interface IdentityRouteOptions {
  identity: Identity;
  viewers: Viewers;
  membership: Membership;
  store: WorkspaceStore;
  publicOrigin: string;
  revokeAppAccess: (userId: string) => Promise<void>;
  registrationPolicies: () => boolean;
}

export async function registerIdentityRoutes(app: FastifyInstance, options: IdentityRouteOptions): Promise<void> {
  const { identity, viewers, membership, store, publicOrigin, revokeAppAccess, registrationPolicies } = options;

  const requestedRole = async (request: FastifyRequest): Promise<{ viewer: Viewer; role: Exclude<MemberRole, "owner"> } | null> => {
    const viewer = await viewers.viewer(request);
    const parsed = roleSchema.safeParse(parseJson(request.body));
    return viewer && parsed.success ? { viewer, role: parsed.data.role } : null;
  };

  const rejectInvitation = async (request: FastifyRequest): Promise<string | null> => {
    const requested = await requestedRole(request);
    if (!requested || !store.canInviteWithRole(requested.viewer.user.id, requested.role)) return "forbidden";
    return store.canAddMember() ? null : "member_limit_reached";
  };

  const rejectRoleChange = async (request: FastifyRequest, userId: string): Promise<string | null> => {
    const requested = await requestedRole(request);
    const memberId = await membership.memberId(userId);
    return requested && memberId && store.canChangeMemberAccess(requested.viewer.user.id, memberId, requested.role) ? null : "forbidden";
  };

  const rejectRemoval = async (request: FastifyRequest, userId: string): Promise<string | null> => {
    const viewer = await viewers.viewer(request);
    const memberId = await membership.memberId(userId);
    return viewer && memberId && store.canManageMember(viewer.user.id, memberId) ? null : "forbidden";
  };

  const rejectMembershipChange = async (request: FastifyRequest, path: string): Promise<string | null> => {
    if (request.method === "POST" && INVITATION_PATH.test(path)) return rejectInvitation(request);
    const member = MEMBER_PATH.exec(path);
    if (!member) return null;
    if (request.method === "PATCH") return rejectRoleChange(request, member[1]!);
    return request.method === "DELETE" ? rejectRemoval(request, member[1]!) : null;
  };

  const rejectRegistrationChange = async (request: FastifyRequest, path: string): Promise<string | null> => {
    if (request.method !== "PUT" || !SETTINGS_PATH.test(path) || registrationPolicies()) return null;
    const patch = registrationPatchSchema.safeParse(parseJson(request.body));
    if (!patch.success) return null;
    const current = await identity.auth.settings();
    const { registration, registrationDomains } = patch.data;
    const changed = (registration !== undefined && registration !== current.registration)
      || (registrationDomains !== undefined && !sameDomains(registrationDomains, current.registrationDomains));
    return changed ? "upgrade_required" : null;
  };

  const handleAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    const path = request.url.split("?")[0]!;
    const rejection = await rejectMembershipChange(request, path) ?? await rejectRegistrationChange(request, path);
    if (rejection) return reply.code(403).header("cache-control", "no-store").send({ error: rejection });
    const changesPassword = request.method !== "GET" && PASSWORD_PATH.test(path);
    const passwordOwner = changesPassword ? await viewers.principal(request) : null;
    const response = await identity.auth.handle(toFetchRequest(request, publicOrigin), clientInfo(request));
    if (passwordOwner && response?.ok) await revokeAppAccess(passwordOwner.account.id);
    return response ? sendFetchResponse(reply, response) : reply.code(404).send({ error: "not_found" });
  };

  const handleOAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    const response = await identity.oauth.handle(toFetchRequest(request, publicOrigin), { clientAddress: request.ip });
    return response ? sendFetchResponse(reply, response) : reply.code(404).send({ error: "not_found" });
  };

  await app.register(async (scope) => {
    scope.removeAllContentTypeParsers();
    scope.addContentTypeParser("*", { parseAs: "buffer", bodyLimit: 256 * 1024 }, (_request, body, done) => done(null, body));
    scope.all("/auth", handleAuth);
    scope.all("/auth/*", handleAuth);
    scope.all("/oauth/*", handleOAuth);
    scope.get("/.well-known/oauth-authorization-server", handleOAuth);
    scope.get("/.well-known/oauth-protected-resource/v1", handleOAuth);
    scope.post("/v1/oauth/consent", async (request, reply) => {
      const viewer = await viewers.viewer(request);
      if (!viewer || viewer.credential.kind !== "session") return reply.code(401).type("text/plain").send("Sign in to continue.");
      return sendFetchResponse(reply, await identity.oauth.submitConsent(toFetchRequest(request, publicOrigin), viewer.accountId));
    });
  });

  app.get<{ Querystring: { request?: string } }>("/v1/oauth/consent", async (request, reply) => {
    const viewer = await viewers.viewer(request);
    if (!viewer || viewer.credential.kind !== "session") return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to continue." });
    const requestId = request.query.request;
    if (!requestId || requestId.length > 128) return reply.code(400).send({ code: "CONSENT_INVALID", message: "Start again from your app." });
    return identity.oauth.loadConsent(requestId, viewer.accountId);
  });
}

function sameDomains(requested: string[], current: string[]): boolean {
  const normalized = new Set(requested.map(normalizeEmailDomain));
  return normalized.size === current.length && current.every((domain) => normalized.has(domain));
}

function parseJson(body: unknown): unknown {
  if (!Buffer.isBuffer(body)) return undefined;
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return undefined;
  }
}
