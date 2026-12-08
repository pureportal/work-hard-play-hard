import type { Channel, ChannelOffer } from "@pureportal/billing-catalog";

export type PricedOffer = ChannelOffer & { formattedPrice?: string | null };

export type HubCheckoutChannel = "web" | "msstore";

export interface PlanOffer {
  offerId: string;
  plan: string;
  kind: "subscription" | "one_time";
  interval: "month" | "year" | null;
  price: { amountMinor: number; currency: string };
}

export interface PlayPurchaseIds {
  obfuscatedAccountId: string;
  obfuscatedProfileId: string;
  binding: string;
}

const CHANNELS: readonly Channel[] = ["web", "google-play", "steam", "msstore"];

export function billingChannel(): Channel {
  const configured = import.meta.env.VITE_BILLING_CHANNEL ?? "web";
  if (!CHANNELS.includes(configured as Channel)) throw new Error(`VITE_BILLING_CHANNEL must be one of ${CHANNELS.join(", ")}`);
  return configured as Channel;
}

export function hubCheckoutChannel(channel: Channel): HubCheckoutChannel | null {
  return channel === "web" || channel === "msstore" ? channel : null;
}

export function sellsInApp(channel: Channel): boolean {
  return channel === "google-play" || hubCheckoutChannel(channel) !== null;
}
