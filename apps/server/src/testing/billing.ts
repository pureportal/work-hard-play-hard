import { generateKeyPairSync, sign } from "node:crypto";
import { HubClient, type LicenceStorage, type PublicLicenceKey, type StoredLicence } from "@pureportal/billing";
import { billingApp } from "@pureportal/billing-catalog";
import { BILLING_APP, Billing } from "../billing/billing.js";

const DAY_MS = 86_400_000;
const { privateKey, publicKey } = generateKeyPairSync("ed25519");

export const TEST_LICENCE_KEY: PublicLicenceKey = { kty: "OKP", crv: "Ed25519", kid: "test-northstar", x: publicKey.export({ format: "jwk" }).x! };

export function signTestLicence(plan: "free" | "pro", expiresAt = Date.now() + 30 * DAY_MS): string {
  const paid = billingApp(BILLING_APP).plans.pro!;
  const issuedAt = Math.floor(Math.min(Date.now(), expiresAt - DAY_MS) / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "EdDSA", typ: "pp-licence+jwt", kid: TEST_LICENCE_KEY.kid });
  const payload = encode({
    iss: "https://account.pureportal.io", aud: BILLING_APP, sub: "hld_test", plan,
    ent: plan === "pro" ? paid.entitlements : [], lim: plan === "pro" ? paid.limits : billingApp(BILLING_APP).freeLimits,
    src: "purchase", ch: "web", paid_through: null,
    iat: issuedAt, nbf: issuedAt, exp: Math.floor(expiresAt / 1000), jti: `lt_${issuedAt}`,
  });
  return `${header}.${payload}.${sign(null, Buffer.from(`${header}.${payload}`), privateKey).toString("base64url")}`;
}

export function memoryLicenceStorage(initial: StoredLicence | null = null): LicenceStorage & { value: StoredLicence | null } {
  const storage = {
    value: initial,
    async load() { return storage.value; },
    async save(licence: StoredLicence) { storage.value = licence; },
    async clear() { storage.value = null; },
  };
  return storage;
}

export function createTestBilling(options: { plan?: "free" | "pro"; expiresAt?: number; storage?: LicenceStorage; fetch?: (request: Request) => Promise<Response> } = {}): Promise<Billing> {
  const plan = options.plan ?? "pro";
  const storage = options.storage
    ?? memoryLicenceStorage(plan === "pro" ? { holderId: "hld_test", credential: "credential", token: signTestLicence("pro", options.expiresAt) } : null);
  return Billing.create({
    storage, name: "Northstar", environment: "test", keys: [TEST_LICENCE_KEY],
    hub: new HubClient({ fetch: options.fetch ?? (async () => { throw new Error("The test hub is offline"); }) }),
  });
}
