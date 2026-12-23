import { ApiError } from "@pureportal/api";
import type { Billing, NorthstarEntitlement } from "./billing.js";

export function requireEntitlement(billing: Billing, entitlement: NorthstarEntitlement): void {
  if (!billing.has(entitlement)) throw new ApiError("forbidden", "Upgrade to use this feature.", { reason: "upgrade_required" });
}
