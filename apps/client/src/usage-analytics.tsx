import { track } from "@pureportal/analytics";
import { Analytics } from "@pureportal/analytics/react";
import type { ClientCommand, SessionState } from "@workhard/shared";
import { isNativeClient } from "./native-client";
import { getServerOrigin, resolveServerUrl } from "./server-url";

const COMMAND_EVENTS: Partial<Record<ClientCommand["type"], string>> = {
  "call.request": "Call started",
  "chess.match_create": "Game started",
  "economy.purchase_asset": "Item bought",
  "game.start": "Game started",
  "meeting.join": "Meeting joined",
  "project.submit": "Build project submitted",
  "public_economy.propose": "Proposal created",
};

export function trackCommand({ type }: ClientCommand): void {
  const event = COMMAND_EVENTS[type];
  if (event) track(event);
}

export function UsageAnalytics({ session }: { session: SessionState }) {
  const { analytics, corporateIdentity, legal, member, setupRequired } = session;
  const nativeOrigin = isNativeClient() ? getServerOrigin() : null;
  return <Analytics
    config={analytics && { ...analytics, url: resolveServerUrl(analytics.url) }}
    name={legal?.operator ?? corporateIdentity.applicationName}
    locale="en"
    notice={member && !setupRequired}
    page="/"
    {...legal && { privacyUrl: legal.privacy }}
    {...nativeOrigin && { origin: nativeOrigin }}
  />;
}
