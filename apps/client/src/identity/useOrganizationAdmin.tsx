import { AuthError, createAuthClient, StepUpDialog, type Methods, type OrganizationInvitation } from "@pureportal/auth-react";
import type { CorporateIdentity, MemberRole } from "@workhard/shared";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { fetchMemberAccount } from "../api";
import { isNativeClient } from "../native-client";
import { AuthTheme } from "./AuthTheme";

const MESSAGES: Record<string, string> = {
  mfa_enrolment_required: "Add a passkey under Security first.",
  member_limit_reached: "The member limit for your plan is reached.",
  forbidden: "You cannot assign this role.",
  invalid_email: "Enter a valid email address.",
  last_admin: "Keep at least one administrator.",
};

interface PendingStepUp {
  methods: Methods;
  finish: (verified: boolean) => void;
}

export interface OrganizationAdmin {
  available: boolean;
  organizationId: string | null;
  invitations: OrganizationInvitation[];
  invite: (email: string, role: Exclude<MemberRole, "owner">) => Promise<string | null>;
  revoke: (id: string) => Promise<void>;
  changeRole: (memberId: string, role: Exclude<MemberRole, "owner">) => Promise<void>;
  dialog: ReactNode;
}

export function useOrganizationAdmin(organizationId: string | null, canManage: boolean, identity: CorporateIdentity): OrganizationAdmin {
  const client = useMemo(() => createAuthClient(), []);
  const available = Boolean(organizationId) && canManage && !isNativeClient();
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [stepUp, setStepUp] = useState<PendingStepUp>();

  const confirmed = useCallback(async <T,>(operation: () => Promise<T>): Promise<T> => {
    try {
      return await operation();
    } catch (reason) {
      if (!(reason instanceof AuthError)) throw reason;
      if (reason.body.error !== "step_up_required") {
        throw new Error(MESSAGES[reason.body.error] ?? "Changes could not be saved. Try again.");
      }
      const verified = await new Promise<boolean>((finish) => setStepUp({ methods: (reason.body as { methods: Methods }).methods, finish }));
      setStepUp(undefined);
      if (!verified) throw new Error("Confirmation was cancelled.");
      return operation();
    }
  }, []);

  useEffect(() => {
    if (!available || !organizationId) return;
    let active = true;
    client.invitations(organizationId).then((loaded) => {
      if (active) setInvitations(loaded);
    }, () => undefined);
    return () => {
      active = false;
    };
  }, [available, client, organizationId]);

  const invite = useCallback(async (email: string, role: Exclude<MemberRole, "owner">) => {
    if (!organizationId) return null;
    const created = await confirmed(() => client.invite(organizationId, email, role));
    setInvitations(await client.invitations(organizationId));
    return created.link ?? null;
  }, [client, confirmed, organizationId]);

  const revoke = useCallback(async (id: string) => {
    if (!organizationId) return;
    await confirmed(() => client.revokeInvitation(organizationId, id));
    setInvitations((current) => current.filter((invitation) => invitation.id !== id));
  }, [client, confirmed, organizationId]);

  const changeRole = useCallback(async (memberId: string, role: Exclude<MemberRole, "owner">) => {
    if (!organizationId) return;
    const { userId } = await fetchMemberAccount(memberId);
    await confirmed(() => client.changeMemberRole(organizationId, userId, role));
  }, [client, confirmed, organizationId]);

  const dialog = stepUp && <AuthTheme identity={identity} locale="en">
    <StepUpDialog methods={stepUp.methods} onVerified={() => stepUp.finish(true)} onCancel={() => stepUp.finish(false)} />
  </AuthTheme>;

  return { available, organizationId, invitations, invite, revoke, changeRole, dialog };
}
