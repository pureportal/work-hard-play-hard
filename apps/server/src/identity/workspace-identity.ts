import type { BreachCheck } from "@pureportal/auth";
import { getEmailDomain, type AuthUser, type MemberRole } from "@workhard/shared";
import type { Pool } from "pg";
import type { WorkspaceStore } from "../store.js";
import type { WorldRuntime } from "../world/world-runtime.js";
import { authTheme, createIdentity, type Identity } from "./identity.js";
import { Membership, MEMBER_ROLES, OWNER_ROLE } from "./membership.js";
import { Viewers } from "./viewers.js";

const BROWSER_ONLY_REASONS = new Set(["user", "sign_out"]);

export interface IdentitySettings {
  pool: Pool;
  secret: string;
  previousSecret?: string | undefined;
  breachCheck: BreachCheck | null;
  now?: () => Date;
}

interface WorkspaceIdentityOptions {
  settings: IdentitySettings;
  publicOrigin: string;
  store: WorkspaceStore;
  runtime: WorldRuntime;
  persist: () => Promise<void>;
  onSessionsRevoked: (memberId: string) => void;
}

export interface WorkspaceIdentity {
  identity: Identity;
  membership: Membership;
  viewers: Viewers;
  revokeAppAccess: (userId: string) => Promise<void>;
}

export function createWorkspaceIdentity(options: WorkspaceIdentityOptions): WorkspaceIdentity {
  const { settings, store, runtime, persist } = options;
  const membership = new Membership(settings.pool);
  const corporateIdentity = store.getCorporateIdentity();

  const removeMember = async (userId: string) => {
    const memberId = await membership.memberId(userId);
    if (!memberId || !store.getMember(memberId)) return;
    store.removeMember(memberId);
    await persist();
    runtime.publishWorkspaceAccess();
  };

  const changeMemberRole = async (userId: string, role: string) => {
    const memberId = await membership.memberId(userId);
    if (!memberId || !store.getMember(memberId) || role === OWNER_ROLE || !MEMBER_ROLES.has(role)) return;
    const member = store.updateMemberAccess(memberId, role as Exclude<MemberRole, "owner">);
    await persist();
    runtime.publishMemberAccess(member);
  };

  const notifySessionsRevoked = async (userId: string) => {
    const memberId = await membership.memberId(userId);
    if (memberId) options.onSessionsRevoked(memberId);
  };

  const registrationAdmits = async (email: string) => {
    const { registration, registrationDomains } = await identity.auth.settings();
    return registration === "open" && (registrationDomains.length === 0 || registrationDomains.includes(getEmailDomain(email)));
  };

  const revokeAppAccess = async (userId: string) => {
    await identity.oauth.revokeUser(userId);
    await notifySessionsRevoked(userId);
  };

  const identity: Identity = createIdentity({
    pool: settings.pool,
    publicOrigin: options.publicOrigin,
    secret: settings.secret,
    previousSecret: settings.previousSecret,
    appName: corporateIdentity.applicationName,
    theme: authTheme(corporateIdentity, options.publicOrigin),
    breachCheck: settings.breachCheck,
    ...(settings.now ? { now: settings.now } : {}),
    isInstanceAdmin: (user) => membership.isAdmin(user.id),
    hooks: {
      async userCreated(user) {
        if (!user.email || !await membership.organizationId() || await membership.hasOpenInvitation(user.email)) return;
        const role = await membership.instanceConnectionRole(user.id) ?? (await registrationAdmits(user.email) ? store.getRegistrationSettings().defaultRole : null);
        if (role && store.canAddMember()) await membership.grant(user.id, role);
      },
      async ownerCreated(user) {
        await identity.auth.createOrganization({
          name: corporateIdentity.applicationName,
          slug: "northstar",
          ownerId: user.id,
          ownerRole: OWNER_ROLE,
        });
      },
      async userDeleting(user) {
        if ((await membership.account(user.id))?.role === OWNER_ROLE) return { blockedBy: "owner" };
        await identity.oauth.revokeUser(user.id);
        await removeMember(user.id);
        return undefined;
      },
      async sessionsRevoked({ userId, reason }) {
        if (!BROWSER_ONLY_REASONS.has(reason)) await identity.oauth.revokeUser(userId);
        await notifySessionsRevoked(userId);
      },
      async memberChanged({ userId, role }) {
        if (role) return changeMemberRole(userId, role);
        await revokeAppAccess(userId);
        await removeMember(userId);
      },
    },
  });

  const viewers = new Viewers({
    identity,
    membership,
    pool: settings.pool,
    publicOrigin: options.publicOrigin,
    async ensureMember(user: AuthUser, role: MemberRole) {
      if (store.getMember(user.id)) return true;
      if (!store.canAddMember()) return false;
      const member = store.addMember(user, role);
      runtime.publishMember(member);
      runtime.publishWorkspaceAccess();
      await persist();
      return true;
    },
  });

  return { identity, membership, viewers, revokeAppAccess };
}
