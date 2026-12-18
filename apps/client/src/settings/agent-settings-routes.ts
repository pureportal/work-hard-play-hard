const SETTINGS_PREFIX = "/settings/";

export const AGENT_SETTINGS_SECTIONS = {
  "connected-apps": "Connected apps",
  "access-tokens": "Access tokens",
  "connect-agent": "Connect an agent",
  webhooks: "Webhooks",
} as const;

export type AgentSettingsSection = keyof typeof AGENT_SETTINGS_SECTIONS;

export const CONNECT_AGENT_PATH: string = `${SETTINGS_PREFIX}connect-agent`;

export function agentSettingsSection(pathname: string): AgentSettingsSection | null {
  if (!pathname.startsWith(SETTINGS_PREFIX)) return null;
  const section = pathname.slice(SETTINGS_PREFIX.length);
  return Object.hasOwn(AGENT_SETTINGS_SECTIONS, section) ? section as AgentSettingsSection : null;
}
