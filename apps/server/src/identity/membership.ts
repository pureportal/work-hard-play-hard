import type { MemberRole } from "@workhard/shared";
import type { Pool } from "pg";

export const OWNER_ROLE = "owner" satisfies MemberRole;
export const ADMIN_ROLES = ["owner", "admin"] as const satisfies readonly MemberRole[];
export const MEMBER_ROLES = new Set<string>(["owner", "admin", "member", "guest"] satisfies MemberRole[]);
const INSTANCE_ORGANIZATION = "(select id from organizations order by created_at limit 1)";

export interface MemberAccount {
  memberId: string;
  role: MemberRole;
}

export class Membership {
  private cachedOrganizationId: string | null = null;

  constructor(private readonly pool: Pool) {}

  async organizationId(): Promise<string | null> {
    if (this.cachedOrganizationId) return this.cachedOrganizationId;
    const { rows } = await this.pool.query<{ id: string }>(`select id::text from organizations where id = ${INSTANCE_ORGANIZATION}`);
    this.cachedOrganizationId = rows[0]?.id ?? null;
    return this.cachedOrganizationId;
  }

  async role(userId: string): Promise<MemberRole | null> {
    const { rows } = await this.pool.query<{ role: string }>(
      `select role from organization_members where organization_id = ${INSTANCE_ORGANIZATION} and user_id = $1`,
      [userId],
    );
    const role = rows[0]?.role;
    return role && MEMBER_ROLES.has(role) ? role as MemberRole : null;
  }

  async allowsTenant(userId: string, tenantId: string): Promise<boolean> {
    return tenantId === await this.organizationId() && await this.role(userId) !== null;
  }

  async isAdmin(userId: string): Promise<boolean> {
    const role = await this.role(userId);
    return role !== null && (ADMIN_ROLES as readonly string[]).includes(role);
  }

  async account(userId: string): Promise<MemberAccount | null> {
    const role = await this.role(userId);
    if (!role) return null;
    const linked = await this.pool.query<{ member_id: string }>(
      `insert into member_accounts (member_id, user_id) values ($1, $2)
       on conflict (user_id) do update set user_id = excluded.user_id returning member_id`,
      [userId, userId],
    );
    return { memberId: linked.rows[0]!.member_id, role };
  }

  async memberId(userId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{ member_id: string }>("select member_id from member_accounts where user_id::text = $1", [userId]);
    return rows[0]?.member_id ?? null;
  }

  async grant(userId: string, role: MemberRole): Promise<void> {
    await this.pool.query(
      `insert into organization_members (organization_id, user_id, role) select id, $1, $2 from organizations where id = ${INSTANCE_ORGANIZATION}
       on conflict (organization_id, user_id) do nothing`,
      [userId, role],
    );
  }

  async userId(memberId: string): Promise<string | null> {
    const { rows } = await this.pool.query<{ user_id: string }>("select user_id::text from member_accounts where member_id = $1", [memberId]);
    return rows[0]?.user_id ?? null;
  }

  async userIds(memberIds: readonly string[]): Promise<string[]> {
    const { rows } = await this.pool.query<{ user_id: string }>("select user_id::text from member_accounts where member_id = any($1)", [memberIds]);
    return rows.map((row) => row.user_id);
  }

  async hasOpenInvitation(email: string): Promise<boolean> {
    const { rows } = await this.pool.query(
      `select 1 from organization_invitations
       where organization_id = ${INSTANCE_ORGANIZATION} and email = $1 and accepted_at is null and expires_at > now()`,
      [email],
    );
    return rows.length > 0;
  }

  async instanceConnectionRole(userId: string): Promise<MemberRole | null> {
    const { rows } = await this.pool.query<{ default_role: string }>(
      `select c.default_role from auth_identities i
       join auth_sso_connections c on c.id = i.connection_id and c.organization_id is null and c.jit_mode = 'verified_domains'
       where i.user_id = $1 limit 1`,
      [userId],
    );
    const role = rows[0]?.default_role;
    return role && role !== OWNER_ROLE && MEMBER_ROLES.has(role) ? role as MemberRole : null;
  }
}
