import { join } from "node:path";
import { DEFAULT_HUB_URL, fileLicenceStorage, HubClient } from "@pureportal/billing";
import type { BillingOptions } from "./billing.js";

export function readBillingEnvironment(environment: NodeJS.ProcessEnv = process.env): Omit<BillingOptions, "name"> {
  const mode = environment.PUREPORTAL_ACCOUNT_ENV ?? "live";
  if (mode !== "live" && mode !== "test") throw new Error("PUREPORTAL_ACCOUNT_ENV must be live or test");
  return {
    environment: mode,
    storage: fileLicenceStorage(join(environment.NORTHSTAR_DATA_DIR ?? join(process.cwd(), ".data"), "pureportal-licence.json")),
    hub: new HubClient({ url: environment.PUREPORTAL_ACCOUNT_URL ?? DEFAULT_HUB_URL }),
  };
}
