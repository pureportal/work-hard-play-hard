import { useEffect, useState } from "react";
import { Bot, ServerCog } from "lucide-react";
import { PrivacySettingsButton } from "@pureportal/analytics/react";
import { SecuritySettings } from "@pureportal/auth-react";
import type { CorporateIdentity, Member, PlayerKidnappingSettings } from "@workhard/shared";
import { version as clientVersion } from "../../package.json";
import { fetchServerVersion } from "../api";
import { SurfaceHeader } from "./SurfaceHeader";
import { SpotifySettings } from "../spotify/SpotifySettings";
import { GitHubConnection } from "../github/GitHubConnection";
import { PolicyEditor } from "./PolicyEditor";
import { ServerConnectionForm } from "./ServerConnectionForm";
import { getServerOrigin } from "../server-url";
import { hasEntitlement, requestPlanTab, useServerPlan } from "../billing/use-server-plan";
import { AuthTheme } from "../identity/AuthTheme";
import { SECURITY_QUERY } from "../identity/IdentityRoutes";
import { isNativeClient } from "../native-client";
import { CONNECT_AGENT_PATH } from "../settings/agent-settings-routes";

const ownerDeletionBlocked = () => "The server owner's account can't be deleted.";

export function SettingsPanel({ onRescue, connected, members, currentUserId, corporateIdentity, playerSettings, onPlayerChange, onServerSettings, onServerChanged, onSignedOut, onClose }: {
  onRescue: () => void; connected: boolean;
  members: Member[]; currentUserId: string; corporateIdentity: CorporateIdentity; playerSettings: PlayerKidnappingSettings;
  onPlayerChange: (settings: PlayerKidnappingSettings) => void; onServerSettings?: (() => void) | undefined; onClose: () => void;
  onServerChanged?: (() => void) | undefined; onSignedOut: () => void;
}) {
  const [serverVersion, setServerVersion] = useState<string | null>();
  const [securityRequested] = useState(() => new URLSearchParams(window.location.search).has(SECURITY_QUERY));
  const { plan } = useServerPlan();

  useEffect(() => {
    const controller = new AbortController();
    void fetchServerVersion(controller.signal)
      .then((version) => {
        if (!controller.signal.aborted) setServerVersion(version);
      })
      .catch(() => {
        if (!controller.signal.aborted) setServerVersion(null);
      });
    return () => controller.abort();
  }, [connected]);

  return <aside className="side-panel settings-panel" aria-label="Settings">
    <SurfaceHeader className="panel-header" title="Settings" onClose={onClose} />
    <div className="panel-scroll settings-panel-scroll">
      {onServerChanged && <details className="settings-section">
        <summary>Server: {new URL(getServerOrigin()!).host}</summary>
        <ServerConnectionForm onConnected={onServerChanged} />
      </details>}
      {onServerSettings && <button className="secondary-button server-settings-entry" onClick={onServerSettings}><ServerCog size={18} />Server settings</button>}
      <button className="secondary-button" disabled={!connected} onClick={onRescue}>Rescue Me</button>
      {!isNativeClient() && <details className="settings-section" open={securityRequested}>
        <summary>Account security</summary>
        <AuthTheme identity={corporateIdentity} locale="en"><SecuritySettings onSignedOut={onSignedOut} deletionBlocked={ownerDeletionBlocked} connectedApps /></AuthTheme>
      </details>}
      {!isNativeClient() && <a className="secondary-button" href={CONNECT_AGENT_PATH}><Bot size={18} />Agents and integrations</a>}
      <PrivacySettingsButton className="secondary-button">Privacy settings</PrivacySettingsButton>
      {hasEntitlement(plan, "integrations.spotify")
        ? <SpotifySettings />
        : plan && onServerSettings && <section className="settings-section" aria-label="Spotify"><h3>Spotify</h3>
          <button type="button" className="primary-button" onClick={() => { requestPlanTab(); onServerSettings(); }}>Upgrade</button></section>}
      <GitHubConnection />
      <section className="settings-section"><h3>Interactions</h3><PolicyEditor label="Who can carry you" policy={playerSettings.carrierPolicy}
        members={members.filter((member) => member.id !== currentUserId)} onChange={(carrierPolicy) => onPlayerChange({ carrierPolicy })} /></section>
    </div>
    <dl className="settings-versions">
      <dt>Client</dt><dd>v{clientVersion}</dd>
      <dt>Server</dt><dd>{serverVersion === null ? "Unavailable" : serverVersion ? `v${serverVersion}` : "Loading…"}</dd>
    </dl>
  </aside>;
}
