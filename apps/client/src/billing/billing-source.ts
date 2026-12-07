import { openUrl } from "@tauri-apps/plugin-opener";
import type { BillingSource } from "@pureportal/billing-react";
import { fetchPlanCheckoutStatus, fetchPlanOffers, refreshPlan, startPlanCheckout, startPlanRestore } from "../api";
import { isNativeClient } from "../native-client";
import { billingChannel, hubCheckoutChannel, type PlanOffer } from "./billing-channel";

function storeChannelUnsupported(): never {
  throw new Error("This build buys through its store.");
}

function createBillingSource(): BillingSource {
  const channel = billingChannel();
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
    open(url) {
      if (isNativeClient()) {
        void openUrl(url);
        return;
      }
      const tab = window.open(url, "_blank");
      if (tab) tab.opener = null;
      else window.location.assign(url);
    },
  };
}

export const billingSource = createBillingSource();
