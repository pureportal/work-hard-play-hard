import { AccessTokens, ConnectAgent, Webhooks } from "@pureportal/integrations-react";
import type { CorporateIdentity } from "@workhard/shared";
import { useEffect, useState, type ReactNode } from "react";
import { fetchSession } from "../api";
import { BrandMark } from "../components/BrandMark";
import { AuthTheme } from "../identity/AuthTheme";
import { AGENT_SETTINGS_SECTIONS, type AgentSettingsSection } from "./agent-settings-routes";
import { ConnectedApps } from "./ConnectedApps";
import "./agent-settings.css";

type PageState =
  | { status: "loading" }
  | { status: "ready"; identity: CorporateIdentity }
  | { status: "failed" };

export function AgentSettingsPage({ section }: { section: AgentSettingsSection }) {
  const [state, setState] = useState<PageState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    void fetchSession().then((session) => {
      if (!active) return;
      if (!session.member) {
        window.location.replace(`/?returnTo=${encodeURIComponent(window.location.pathname)}`);
        return;
      }
      setState({ status: "ready", identity: session.corporateIdentity });
    }).catch(() => {
      if (active) setState({ status: "failed" });
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (state.status === "ready") document.getElementById(section)?.scrollIntoView();
  }, [section, state.status]);

  if (state.status === "failed") return <main className="agent-settings"><p role="alert">Server could not be reached. Reload to try again.</p></main>;
  if (state.status === "loading") return null;

  const content: Record<AgentSettingsSection, ReactNode> = {
    "connected-apps": <ConnectedApps />,
    "access-tokens": <AccessTokens />,
    "connect-agent": <ConnectAgent slug="northstar" name={state.identity.applicationName} mcpUrl={`${window.location.origin}/mcp`} />,
    webhooks: <Webhooks />,
  };

  return <main className="agent-settings">
    <header>
      <a href="/" aria-label="Back to the office"><BrandMark identity={state.identity} size={27} /></a>
      <h1>Agents and integrations</h1>
    </header>
    <AuthTheme identity={state.identity} locale="en">
      {(Object.keys(AGENT_SETTINGS_SECTIONS) as AgentSettingsSection[]).map((id) => <section key={id} id={id} aria-labelledby={`${id}-heading`}>
        <h2 id={`${id}-heading`}>{AGENT_SETTINGS_SECTIONS[id]}</h2>
        {content[id]}
      </section>)}
    </AuthTheme>
  </main>;
}
