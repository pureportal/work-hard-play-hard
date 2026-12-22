import type { paths } from "../office-api/schema";

type AuthorizationRequest = paths["/authorization-requests/{requestId}"]["get"]["responses"][200]["content"]["application/json"];
export type Trust = Extract<AuthorizationRequest, { status: "ready" }>["trust"];

export function trustLine(trust: Trust): string {
  if (trust.kind === "verified") return `Published by ${trust.domain}`;
  if (trust.kind === "desktop") return "App on this device";
  return `Unverified app. It returns to ${trust.redirectHost}.`;
}
