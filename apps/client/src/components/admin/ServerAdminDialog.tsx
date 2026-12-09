import { useState, type ReactNode } from "react";
import type { CorporateIdentity, CorporateIdentitySettings, Member, MemberRole, RegistrationSettings } from "@workhard/shared";
import type { Invitations } from "../../identity/useInvitations";
import { isNativeClient } from "../../native-client";
import { WorkspaceDialog } from "../WorkspaceDialog";
import { DialogTabs } from "../DialogTabs";
import { RegistrationAdminEditor } from "./RegistrationAdminEditor";
import { CorporateIdentityEditor } from "../CorporateIdentityEditor";
import { SpotifyAppEditor } from "./SpotifyAppEditor";
import { GitHubAppEditor } from "./GitHubAppEditor";
import { MemberAdministration } from "./MemberAdministration";
import { SignInProviderEditor } from "./SignInProviderEditor";
import { ApprovalRatesEditor } from "./ApprovalRatesEditor";
import { PlanSettings } from "./PlanSettings";
import { hasEntitlement, takePlanTabRequest, useServerPlan } from "../../billing/use-server-plan";
import "../../server-admin.css";

type AdminTab = "members" | "registration" | "sign-in" | "approvals" | "branding" | "spotify" | "github" | "plan";

export interface ServerAdminDialogProps {
  members: Member[]; currentUser: Member; invitations: Invitations;
  corporateIdentity: CorporateIdentity;
  onAccessChange: (id: string, role: Exclude<MemberRole, "owner">) => Promise<void>;
  onRegistrationSettingsSave: (settings: RegistrationSettings) => Promise<void>;
  onCorporateIdentitySave: (settings: CorporateIdentitySettings) => Promise<void>;
  onCorporateLogoUpload: (file: File) => Promise<void>; onCorporateLogoRemove: () => Promise<void>; onClose: () => void;
}

export function ServerAdminDialog(props: ServerAdminDialogProps) {
  const [tab, setTab] = useState<AdminTab>(() => takePlanTabRequest() ? "plan" : "members");
  const { plan, reload } = useServerPlan();
  const upgrade = () => setTab("plan");
  const paid = (entitlement: string, feature: ReactNode) => plan && (hasEntitlement(plan, entitlement)
    ? feature
    : <section className="settings-section"><button type="button" className="primary-button" onClick={upgrade}>Upgrade</button></section>);
  const memberLimit = plan?.limits.members ?? null;
  return <WorkspaceDialog title="Server settings" className="server-admin-dialog" onClose={props.onClose}>
    <DialogTabs label="Server settings" value={tab} onChange={setTab} tabs={[
      { id: "members", label: "User roles" }, { id: "registration", label: "Registration" },
      ...(props.currentUser.role === "owner" && !isNativeClient() ? [{ id: "sign-in" as const, label: "Sign-in" }] : []),
      { id: "approvals", label: "Approvals" }, { id: "branding", label: "Appearance" }, { id: "spotify", label: "Spotify" },
      { id: "github", label: "GitHub" }, { id: "plan", label: "Plan" },
    ]}>
      <div className="server-admin-content">
        {tab === "members" && <MemberAdministration {...props} canInvite={memberLimit === null || props.members.length < memberLimit} onUpgrade={upgrade} />}
        {tab === "registration" && paid("registration.policies", <RegistrationAdminEditor canAssignAdministrators={props.currentUser.role === "owner"} onSave={props.onRegistrationSettingsSave} />)}
        {tab === "sign-in" && <SignInProviderEditor identity={props.corporateIdentity} />}
        {tab === "approvals" && <ApprovalRatesEditor />}
        {tab === "branding" && paid("branding", <CorporateIdentityEditor identity={props.corporateIdentity} onSave={props.onCorporateIdentitySave} onLogoUpload={props.onCorporateLogoUpload} onLogoRemove={props.onCorporateLogoRemove} />)}
        {tab === "spotify" && paid("integrations.spotify", <SpotifyAppEditor />)}
        {tab === "github" && <GitHubAppEditor />}
        {tab === "plan" && <PlanSettings onChange={reload} />}
      </div>
    </DialogTabs>
  </WorkspaceDialog>;
}
