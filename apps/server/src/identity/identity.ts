import { createAuth, pwnedPasswordsCheck, type Auth, type AuthHooks, type AuthUser, type BreachCheck, type Theme } from "@pureportal/auth";
import { createAuthorizationServer, type AuthorizationServer } from "@pureportal/oauth";
import { createPgOAuthStore } from "@pureportal/oauth/pg";
import { createConnectedAppsSource } from "@pureportal/server";
import { createPgAuditStore } from "@pureportal/server/pg";
import type { CorporateIdentity } from "@workhard/shared";
import type { Pool } from "pg";
import { ADMIN_ROLES, MEMBER_ROLES, OWNER_ROLE, type Membership } from "./membership.js";

export const ACTION_PAGE_PATH = "/sign-in/action";
export const APP_CLIENT_ID = "northstar-app";
const LEGAL_VERSIONS = { terms: "2026-12", privacy: "2026-12" };

export interface Identity {
  auth: Auth;
  oauth: AuthorizationServer;
}

export interface IdentityOptions {
  pool: Pool;
  publicOrigin: string;
  secret: string;
  previousSecret?: string | undefined;
  appName: string;
  theme: Theme;
  breachCheck: BreachCheck | null;
  pureportalIssuer?: string | undefined;
  hooks?: AuthHooks;
  isInstanceAdmin?: (user: AuthUser) => Promise<boolean>;
  membership: Membership;
  now?: () => Date;
}

export function createIdentity(options: IdentityOptions): Identity {
  const origin = new URL(options.publicOrigin);
  const oauth = createAuthorizationServer({
    issuer: origin.origin,
    resourceName: options.appName,
    tokenPrefix: "northstar",
    secret: options.secret,
    store: createPgOAuthStore(options.pool),
    tenantAllowed: (userId, tenantId) => options.membership.allowsTenant(userId, tenantId),
    firstPartyClients: [{ clientId: APP_CLIENT_ID, name: options.appName, redirectUris: ["http://127.0.0.1/callback"] }],
    ...(options.now ? { now: options.now } : {}),
  });
  const auth = createAuth({
    appName: options.appName,
    slug: "northstar",
    publicOrigin: origin.origin,
    pool: options.pool,
    secret: options.secret,
    ...(options.previousSecret ? { previousSecret: options.previousSecret } : {}),
    kind: "business",
    methods: {
      passkey: origin.protocol === "https:" || origin.hostname === "localhost",
      email: true,
      password: true,
    },
    breachCheck: options.breachCheck,
    legalVersions: LEGAL_VERSIONS,
    theme: options.theme,
    actionPagePath: ACTION_PAGE_PATH,
    connectedApps: createConnectedAppsSource({ authorizationServer: oauth, auditStore: createPgAuditStore(options.pool), ...(options.now ? { now: options.now } : {}) }),
    federation: { privateNetwork: true, pureportal: options.pureportalIssuer ? { issuer: options.pureportalIssuer } : {}, organizations: { roles: [...MEMBER_ROLES], adminRoles: [...ADMIN_ROLES], ownerRoles: [OWNER_ROLE] } },
    ...(options.hooks ? { hooks: options.hooks } : {}),
    ...(options.isInstanceAdmin ? { isInstanceAdmin: options.isInstanceAdmin } : {}),
    ...(options.now ? { now: options.now } : {}),
  });
  return { auth, oauth };
}

export function authTheme(corporateIdentity: CorporateIdentity, publicOrigin: string): Theme {
  return {
    logoUrl: corporateIdentity.logoUrl ? new URL(corporateIdentity.logoUrl, publicOrigin).toString() : null,
    accent: corporateIdentity.primaryColor,
    foreground: "#172033",
    background: "#ffffff",
    radius: "8px",
    fontFamily: "Inter, system-ui, sans-serif",
  };
}

export function readBreachCheck(environment: NodeJS.ProcessEnv = process.env): BreachCheck | null {
  const setting = environment.PASSWORD_BREACH_CHECK?.trim().toLowerCase() ?? "on";
  if (setting === "off") return null;
  if (setting !== "on") throw new Error("PASSWORD_BREACH_CHECK must be on or off.");
  return pwnedPasswordsCheck();
}

export function readPurePortalIssuer(environment: NodeJS.ProcessEnv = process.env): string | undefined {
  return environment.PUREPORTAL_ACCOUNT_URL?.trim().replace(/\/+$/, "") || undefined;
}

export function readAuthSecret(environment: NodeJS.ProcessEnv = process.env): { secret: string; previousSecret?: string } {
  const secret = environment.AUTH_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("AUTH_SECRET must hold at least 32 bytes.");
  const previousSecret = environment.AUTH_SECRET_PREVIOUS?.trim();
  return previousSecret ? { secret, previousSecret } : { secret };
}
