import type { ClientInfo } from "@pureportal/auth";
import { AuthenticationError } from "@pureportal/oauth";
import type { AuthUser, MemberRole } from "@workhard/shared";
import type { FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { clientInfo, toFetchRequest } from "./fetch-bridge.js";
import type { Identity } from "./identity.js";
import type { Membership } from "./membership.js";

export type Credential = { kind: "session"; id: string } | { kind: "grant"; id: string };

export interface Principal {
  account: AuthUser;
  credential: Credential;
}

export interface Viewer {
  user: AuthUser;
  accountId: string;
  role: MemberRole;
  credential: Credential;
}

export interface MemberSession {
  userId: string;
  sessionId: string;
  isActive: () => Promise<boolean>;
}

interface ViewerOptions {
  identity: Identity;
  membership: Membership;
  pool: Pool;
  publicOrigin: string;
  ensureMember: (user: AuthUser, role: MemberRole) => Promise<boolean>;
}

const BEARER_PROTOCOL_PREFIX = "bearer.";

export class Viewers {
  constructor(private readonly options: ViewerOptions) {}

  principal(request: FastifyRequest): Promise<Principal | null> {
    return this.authenticate(toFetchRequest(request, this.options.publicOrigin), clientInfo(request));
  }

  async viewer(request: FastifyRequest): Promise<Viewer | null> {
    const principal = await this.principal(request);
    return principal && this.member(principal);
  }

  async member(principal: Principal): Promise<Viewer | null> {
    const account = await this.options.membership.account(principal.account.id);
    if (!account) return null;
    const user = { ...principal.account, id: account.memberId };
    if (!await this.options.ensureMember(user, account.role)) return null;
    return { user, accountId: principal.account.id, role: account.role, credential: principal.credential };
  }

  async session(headers: Headers): Promise<MemberSession | null> {
    const principal = await this.authenticate(new Request(this.options.publicOrigin, { headers }), { ip: null, country: null });
    const viewer = principal && await this.member(principal);
    if (!viewer) return null;
    const sessionId = viewer.credential.id;
    return {
      userId: viewer.user.id,
      sessionId,
      isActive: async () => (await this.session(headers))?.sessionId === sessionId,
    };
  }

  async apiMember(userId: string): Promise<AuthUser | null> {
    const account = await this.activeAccount(userId);
    const member = account && await this.options.membership.account(account.id);
    if (!account || !member) return null;
    const user = { ...account, id: member.memberId };
    return await this.options.ensureMember(user, member.role) ? user : null;
  }

  private async authenticate(request: Request, client: ClientInfo): Promise<Principal | null> {
    const token = bearerToken(request.headers);
    if (token) {
      const granted = await this.appGrant(token);
      const account = granted && await this.activeAccount(granted.userId);
      return account ? { account, credential: { kind: "grant", id: granted.grantId } } : null;
    }
    const signedIn = await this.options.identity.auth.signedIn(request, client);
    if (!signedIn || signedIn.user.status !== "active") return null;
    return {
      account: accountUser(signedIn.user.id, signedIn.user.email, signedIn.user.displayName),
      credential: { kind: "session", id: signedIn.session.idHash },
    };
  }

  private async appGrant(token: string): Promise<{ userId: string; grantId: string } | null> {
    const request = new Request(this.options.publicOrigin, { headers: { authorization: `Bearer ${token}` } });
    try {
      const principal = await this.options.identity.oauth.authenticateApi(request);
      return principal.kind === "first_party" ? principal : null;
    } catch (error) {
      if (error instanceof AuthenticationError) return null;
      throw error;
    }
  }

  private async activeAccount(userId: string): Promise<AuthUser | null> {
    const { rows } = await this.options.pool.query<{ id: string; email: string | null; display_name: string | null }>(
      "select id::text, email, display_name from users where id::text = $1 and status = 'active'",
      [userId],
    );
    const row = rows[0];
    return row ? accountUser(row.id, row.email, row.display_name) : null;
  }
}

export function accountUser(id: string, email: string | null, displayName: string | null): AuthUser {
  const address = email ?? "";
  const name = displayName?.trim() || address.split("@")[0] || "Member";
  return { id, name: name.slice(0, 64), email: address };
}

function bearerToken(headers: Headers): string | null {
  const match = /^Bearer\s+(\S+)$/i.exec(headers.get("authorization") ?? "");
  if (match) return match[1]!;
  const protocol = (headers.get("sec-websocket-protocol") ?? "")
    .split(",")
    .map((value) => value.trim())
    .find((value) => value.startsWith(BEARER_PROTOCOL_PREFIX));
  return protocol ? protocol.slice(BEARER_PROTOCOL_PREFIX.length) : null;
}
