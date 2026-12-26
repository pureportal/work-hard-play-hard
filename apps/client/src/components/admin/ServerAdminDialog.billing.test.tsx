import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { PlanState } from "@pureportal/billing-react";
import type { Member } from "@workhard/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRegistrationSettings } from "../../office-api/administration";
import { fetchPlan, fetchPlanOffers, refreshPlan, startPlanCheckout } from "../../office-api/plan";
import { createTestCorporateIdentity } from "../../test-fixtures";
import { ServerAdminDialog } from "./ServerAdminDialog";

vi.mock("../../office-api/plan", () => ({
  fetchPlan: vi.fn(), refreshPlan: vi.fn(), fetchPlanOffers: vi.fn(), startPlanCheckout: vi.fn(), fetchPlanCheckoutStatus: vi.fn(), startPlanRestore: vi.fn(),
}));
vi.mock("../../office-api/administration", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../office-api/administration")>(),
  fetchRegistrationSettings: vi.fn(),
}));
vi.mock("../Avatar", () => ({ Avatar: () => null }));

const free: PlanState = { plan: "free", entitlements: [], limits: { members: 10 }, validUntil: null };
const pro: PlanState = { plan: "pro", entitlements: ["members.unlimited", "branding", "registration.policies", "integrations.spotify"], limits: { members: null }, validUntil: "2027-01-07T00:00:00.000Z" };
const signInSettings = {
  registration: "closed", registrationDomains: [], methods: { passkey: true, password: true, emailCode: true, emailLink: true }, pureportal: false,
  configured: true, capabilities: { passkey: true, password: true, email: true }, required: [], mail: null, pureportalMode: "instance", pureportalAvailable: false, operatorProvidesLegal: true,
  operator: { name: "Example Office", address: "Example Street 1, 12345 Example", email: "office@example.com", phone: null, details: null, terms: { url: "https://example.com/terms" }, privacy: { url: "https://example.com/privacy" } },
};
const authConfig = {
  appName: "Northstar", methods: { passkey: true, email: true, password: true }, usernames: false, emailLink: true, registration: "closed", rpId: "localhost", setup: null, operatorProvidesLegal: true, legal: null,
};
const members = Array.from({ length: 10 }, (_, index) => ({ id: `user-${index}`, name: `Person ${index}`, email: `person${index}@example.com`, role: index === 0 ? "owner" : "member" }) as Member);

function renderDialog() {
  const noop = vi.fn(async () => undefined);
  const organization = { available: true, organizationId: "office-1", invitations: [], invite: async () => null, revoke: noop, changeRole: noop, dialog: null };
  return render(<ServerAdminDialog analytics={null} members={members} currentUser={members[0]!} organization={organization} corporateIdentity={createTestCorporateIdentity()}
    onCorporateIdentitySave={noop} onCorporateLogoUpload={noop} onCorporateLogoRemove={noop} onClose={vi.fn()} />);
}

beforeEach(() => {
  vi.mocked(fetchPlanOffers).mockResolvedValue([
    { offerId: "northstar.pro.monthly.v1", plan: "pro", kind: "subscription", interval: "month", price: { amountMinor: 1900, currency: "EUR" } },
    { offerId: "northstar.pro.lifetime.v1", plan: "pro", kind: "one_time", interval: null, price: { amountMinor: 29000, currency: "EUR" } },
  ]);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); vi.unstubAllGlobals(); });

describe("server settings connected apps", () => {
  it("lists the apps members connected to the office on every plan", async () => {
    vi.mocked(fetchPlan).mockResolvedValue(free);
    vi.mocked(refreshPlan).mockResolvedValue(free);
    const fetched = vi.fn(async () => Response.json({ apps: [{
      kind: "personal_access_token", id: "token-1", name: "Nightly sync", trust: null, scopes: ["mcp:read"], createdAt: "2026-12-01T00:00:00.000Z", lastUsedAt: null, toolCalls: 3, alerts: [],
      member: { userId: "user-1", email: "person1@example.com", displayName: "Person 1" },
    }] }));
    vi.stubGlobal("fetch", fetched);
    renderDialog();

    fireEvent.click(await screen.findByRole("tab", { name: "Connected apps" }));

    const app = await screen.findByRole("group", { name: "Nightly sync" });
    expect(app.textContent).toContain("Person 1");
    expect(app.textContent).toContain("Tool calls in the last 30 days: 3");
    expect(fetched).toHaveBeenCalledWith("/auth/organizations/office-1/connected-apps", expect.anything());
  });
});

describe("server settings plan gating", () => {
  it("shows Upgrade in place of a full office's invite and the paid settings", async () => {
    vi.mocked(fetchPlan).mockResolvedValue(free);
    vi.mocked(refreshPlan).mockResolvedValue(free);
    renderDialog();

    await waitFor(() => expect(screen.getByRole("button", { name: "Upgrade" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "Invite" })).toBeNull();
    fireEvent.click(screen.getByRole("tab", { name: "Appearance" }));
    expect(screen.queryByRole("button", { name: "Upload logo" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Upgrade" }));

    await waitFor(() => expect(screen.getAllByRole("button", { name: "Upgrade" })).toHaveLength(2));
    expect(screen.getByText(/^Pro · \D*19\D* \/ month$/)).toBeTruthy();
    expect(screen.getByText(/^Pro · \D*290\D* lifetime$/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Restore purchase" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Cancel subscription" })).toBeNull();
  });

  it("opens the hub checkout from Upgrade", async () => {
    vi.mocked(fetchPlan).mockResolvedValue(free);
    vi.mocked(refreshPlan).mockResolvedValue(free);
    vi.mocked(startPlanCheckout).mockResolvedValue({ id: "ci_1", url: "https://account.pureportal.io/checkout/ci_1" });
    const open = vi.fn(() => ({ opener: window }));
    vi.stubGlobal("open", open);
    renderDialog();

    fireEvent.click(await screen.findByRole("tab", { name: "Plan" }));
    const [monthly] = await screen.findAllByRole("button", { name: "Upgrade" });
    fireEvent.click(monthly!);

    await waitFor(() => expect(open).toHaveBeenCalledWith("https://account.pureportal.io/checkout/ci_1", "_blank"));
    expect(startPlanCheckout).toHaveBeenCalledWith("northstar.pro.monthly.v1", "web");
  });

  it.each([[free, false], [pro, true]] as const)("shows the kit sign-in settings and gates the default role", async (plan, paid) => {
    vi.mocked(fetchPlan).mockResolvedValue(plan);
    vi.mocked(refreshPlan).mockResolvedValue(plan);
    vi.mocked(fetchRegistrationSettings).mockResolvedValue({ defaultRole: "member" });
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => Response.json(String(input).endsWith("/auth/config") ? authConfig : signInSettings)));
    renderDialog();

    fireEvent.click(await screen.findByRole("tab", { name: "Sign-in" }));
    expect(await screen.findByRole("radio", { name: "Invited people only" })).toHaveProperty("checked", true);
    expect(screen.queryByRole("heading", { name: "Sign-in" })).toBeNull();
    if (paid) expect(await screen.findByRole("combobox", { name: "Default role" })).toBeTruthy();
    else expect(await screen.findByRole("button", { name: "Upgrade" })).toBeTruthy();
    expect(screen.queryByRole("combobox", { name: "Default role" }) !== null).toBe(paid);
  });

  it("shows the paid settings and plan management with Pro", async () => {
    vi.mocked(fetchPlan).mockResolvedValue(pro);
    vi.mocked(refreshPlan).mockResolvedValue(pro);
    renderDialog();

    await waitFor(() => expect(screen.getByRole("button", { name: "Invite" })).toBeTruthy());
    fireEvent.click(screen.getByRole("tab", { name: "Appearance" }));
    expect(await screen.findByRole("button", { name: "Upload logo" })).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Plan" }));
    expect(await screen.findByRole("link", { name: "Manage plan" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Cancel subscription" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Upgrade" })).toBeNull();
  });
});
