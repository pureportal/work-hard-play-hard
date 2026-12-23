import { afterEach, describe, expect, it, vi } from "vitest";

const { invoke, fetchPlayPurchaseIds } = vi.hoisted(() => ({ invoke: vi.fn(), fetchPlayPurchaseIds: vi.fn() }));

vi.mock("@tauri-apps/api/core", () => ({ invoke }));
vi.mock("../office-api/plan", () => ({
  fetchPlayPurchaseIds, fetchPlanCheckoutStatus: vi.fn(), fetchPlanOffers: vi.fn(), refreshPlan: vi.fn(), startPlanCheckout: vi.fn(), startPlanRestore: vi.fn(),
}));

const ids = { obfuscatedAccountId: "account", obfuscatedProfileId: "profile", binding: "binding" };

async function playSource() {
  vi.stubEnv("VITE_BILLING_CHANNEL", "google-play");
  vi.resetModules();
  return (await import("./billing-source")).billingSource;
}

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

describe("Google Play billing source", () => {
  it("buys for the server with its purchase IDs", async () => {
    fetchPlayPurchaseIds.mockResolvedValue(ids);
    invoke.mockResolvedValue({ productId: "northstar_pro", status: "completed", plan: "pro" });
    const source = await playSource();

    await expect(source.checkout("northstar.pro.monthly.v1")).resolves.toEqual({ kind: "store", status: "completed" });
    expect(fetchPlayPurchaseIds).toHaveBeenCalledWith("northstar.pro.monthly.v1");
    expect(invoke).toHaveBeenCalledWith("play_purchase", { offerId: "northstar.pro.monthly.v1", ids });
  });

  it("restores for the server with its purchase IDs", async () => {
    fetchPlayPurchaseIds.mockResolvedValue(ids);
    invoke.mockResolvedValue([]);
    const source = await playSource();

    await expect(source.restore()).resolves.toEqual({ kind: "store" });
    expect(fetchPlayPurchaseIds).toHaveBeenCalledWith(null);
    expect(invoke).toHaveBeenCalledWith("play_restore", { ids });
  });
});
