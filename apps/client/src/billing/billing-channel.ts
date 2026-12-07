import type { Channel } from "@pureportal/billing-catalog";

export type HubCheckoutChannel = "web" | "msstore";

export interface PlanOffer {
  offerId: string;
  plan: string;
  kind: "subscription" | "one_time";
  interval: "month" | "year" | null;
  price: { amountMinor: number; currency: string };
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
