import type { AnalyticsConfig } from "@pureportal/analytics";
import { OrganizationConnectedApps, SignInSettingsPanel } from "@pureportal/auth-react";
import { useState, type ReactNode } from "react";
import type { CorporateIdentity, CorporateIdentitySettings, Member } from "@workhard/shared";
import { AuthTheme } from "../../identity/AuthTheme";
import { SECURITY_QUERY } from "../../identity/IdentityRoutes";
import { PRIVACY_DETAILS } from "../../identity/privacy-details";
import type { OrganizationAdmin } from "../../identity/useOrganizationAdmin";
import { isNativeClient } from "../../native-client";
import { WorkspaceDialog } from "../WorkspaceDialog";
import { DialogTabs } from "../DialogTabs";
import { CorporateIdentityEditor } from "../CorporateIdentityEditor";
import { SpotifyAppEditor } from "./SpotifyAppEditor";
import { GitHubAppEditor } from "./GitHubAppEditor";
import { MemberAdministration } from "./MemberAdministration";
import { SignInProviderEditor } from "./SignInProviderEditor";
import { DefaultRoleEditor } from "./DefaultRoleEditor";
import { ApprovalRatesEditor } from "./ApprovalRatesEditor";
import { PlanSettings } from "./PlanSettings";
import { hasEntitlement, takePlanTabRequest, useServerPlan } from "../../billing/use-server-plan";
import "../../server-admin.css";

type AdminTab = "members" | "sign-in" | "connected-apps" | "approvals" | "branding" | "spotify" | "github" | "plan";

export interface ServerAdminDialogProps {
  analytics: AnalyticsConfig | null;
  members: Member[]; currentUser: Member; organization: OrganizationAdmin;
  corporateIdentity: CorporateIdentity;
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
      { id: "members", label: "User roles" },
      ...(isNativeClient() ? [] : [{ id: "sign-in" as const, label: "Sign-in" }]),
      ...(props.organization.organizationId && props.organization.available ? [{ id: "connected-apps" as const, label: "Connected apps" }] : []),
      { id: "approvals", label: "Approvals" }, { id: "branding", label: "Appearance" }, { id: "spotify", label: "Spotify" },
      { id: "github", label: "GitHub" }, { id: "plan", label: "Plan" },
    ]}>
      <div className="server-admin-content">
        {tab === "members" && <MemberAdministration {...props} canInvite={memberLimit === null || props.members.length < memberLimit} onUpgrade={upgrade} />}
        {tab === "sign-in" && <>
          <AuthTheme identity={props.corporateIdentity} locale="en"><SignInSettingsPanel embedded privacyDetails={PRIVACY_DETAILS} analytics={props.analytics} /></AuthTheme>
          {paid("registration.policies", <DefaultRoleEditor canAssignAdministrators={props.currentUser.role === "owner"} />)}
          {props.currentUser.role === "owner" && <SignInProviderEditor identity={props.corporateIdentity} />}
        </>}
        {tab === "connected-apps" && props.organization.organizationId && <AuthTheme identity={props.corporateIdentity} locale="en">
          <OrganizationConnectedApps organizationId={props.organization.organizationId} securityUrl={`/?${SECURITY_QUERY}`} />
        </AuthTheme>}
        {tab === "approvals" && <ApprovalRatesEditor />}
        {tab === "branding" && paid("branding", <CorporateIdentityEditor identity={props.corporateIdentity} onSave={props.onCorporateIdentitySave} onLogoUpload={props.onCorporateLogoUpload} onLogoRemove={props.onCorporateLogoRemove} />)}
        {tab === "spotify" && paid("integrations.spotify", <SpotifyAppEditor />)}
        {tab === "github" && <GitHubAppEditor />}
        {tab === "plan" && <PlanSettings onChange={reload} />}
      </div>
    </DialogTabs>
  </WorkspaceDialog>;
}
