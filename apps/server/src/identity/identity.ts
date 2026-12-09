import { createAuth, pwnedPasswordsCheck, type Auth, type AuthHooks, type BreachCheck, type Mailer, type Theme } from "@pureportal/auth";
import { createAuthorizationServer, type AuthorizationServer } from "@pureportal/oauth";
import { createPgOAuthStore } from "@pureportal/oauth/pg";
import type { Pool } from "pg";
import { ADMIN_ROLES, MEMBER_ROLES, OWNER_ROLE } from "./membership.js";

export const ACTION_PAGE_PATH = "/sign-in/action";
export const CONSENT_PAGE_PATH = "/sign-in/consent";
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
  mailer: Mailer | null;
  breachCheck: BreachCheck | null;
  hooks: Required<Pick<AuthHooks, "userCreated" | "ownerCreated" | "userDeleting" | "sessionsRevoked" | "memberChanged">>;
  now?: () => Date;
}

export function createIdentity(options: IdentityOptions): Identity {
  const origin = new URL(options.publicOrigin);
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
      email: options.mailer !== null,
      password: true,
    },
    mailer: options.mailer,
    breachCheck: options.breachCheck,
    legalVersions: LEGAL_VERSIONS,
    theme: options.theme,
    actionPagePath: ACTION_PAGE_PATH,
    federation: { privateNetwork: true, organizations: { roles: [...MEMBER_ROLES], adminRoles: [...ADMIN_ROLES], ownerRoles: [OWNER_ROLE] } },
    hooks: options.hooks,
    ...(options.now ? { now: options.now } : {}),
  });
  const oauth = createAuthorizationServer({
    issuer: origin.origin,
    resourcePath: "/v1",
    resourceName: options.appName,
    tokenPrefix: "nst",
    secret: options.secret,
    store: createPgOAuthStore(options.pool),
    consentPath: CONSENT_PAGE_PATH,
    ...(options.now ? { now: options.now } : {}),
  });
  return { auth, oauth };
}

export function readBreachCheck(environment: NodeJS.ProcessEnv = process.env): BreachCheck | null {
  const setting = environment.PASSWORD_BREACH_CHECK?.trim().toLowerCase() ?? "on";
  if (setting === "off") return null;
  if (setting !== "on") throw new Error("PASSWORD_BREACH_CHECK must be on or off.");
  return pwnedPasswordsCheck();
}

export function readAuthSecret(environment: NodeJS.ProcessEnv = process.env): { secret: string; previousSecret?: string } {
  const secret = environment.AUTH_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error("AUTH_SECRET must hold at least 32 bytes.");
  const previousSecret = environment.AUTH_SECRET_PREVIOUS?.trim();
  return previousSecret ? { secret, previousSecret } : { secret };
}
