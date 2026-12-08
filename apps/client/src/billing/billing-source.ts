import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { BillingSource, StorePurchaseStatus } from "@pureportal/billing-react";
import { fetchPlanCheckoutStatus, fetchPlanOffers, fetchPlayPurchaseIds, refreshPlan, startPlanCheckout, startPlanRestore } from "../api";
import { isNativeClient } from "../native-client";
import { billingChannel, hubCheckoutChannel, type PlanOffer, type PricedOffer } from "./billing-channel";

function storeChannelUnsupported(): never {
  throw new Error("This build buys through its store.");
}

function open(url: string): void {
  if (isNativeClient()) {
    void openUrl(url);
    return;
  }
  const tab = window.open(url, "_blank");
  if (tab) tab.opener = null;
  else window.location.assign(url);
}

function playBillingSource(): BillingSource {
  return {
    app: "northstar",
    channel: "google-play",
    plan: refreshPlan,
    offers: () => invoke<PricedOffer[]>("play_offers"),
    async checkout(offerId) {
      const ids = await fetchPlayPurchaseIds(offerId);
      const result = await invoke<{ status: StorePurchaseStatus }>("play_purchase", { offerId, ids });
      return { kind: "store", status: result.status };
    },
    intentStatus: fetchPlanCheckoutStatus,
    async restore() {
      await invoke("play_restore", { ids: await fetchPlayPurchaseIds(null) });
      return { kind: "store" };
    },
    open,
  };
}

function createBillingSource(): BillingSource {
  const channel = billingChannel();
  if (channel === "google-play") return playBillingSource();
  const hubChannel = hubCheckoutChannel(channel);
  return {
    app: "northstar",
    channel,
    plan: refreshPlan,
    async offers() {
      if (!hubChannel) return [];
      return (await fetchPlanOffers(hubChannel)).map((offer: PlanOffer) => ({ ...offer, plan: offer.plan as "pro", seatPrice: null, product: { store: "hub" as const } }));
    },
    async checkout(offerId) {
      if (!hubChannel) return storeChannelUnsupported();
      const intent = await startPlanCheckout(offerId, hubChannel);
      return { kind: "browser", intentId: intent.intentId, url: intent.url };
    },
    intentStatus: fetchPlanCheckoutStatus,
    async restore() {
      if (!hubChannel) return storeChannelUnsupported();
      return { kind: "browser", url: (await startPlanRestore()).url };
    },
    open,
  };
}

export const billingSource = createBillingSource();
