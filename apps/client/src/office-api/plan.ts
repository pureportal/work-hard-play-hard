import type { IntentStatus, PlanState } from "@pureportal/billing-react";
import type { HubCheckoutChannel, PlanOffer, PlayPurchaseIds } from "../billing/billing-channel";
import { failure, officeApi } from "./client";

const PLAN_UNAVAILABLE = "Plan could not load.";
const PAYMENTS_UNAVAILABLE = "Payments are unavailable right now. Try again later.";

export async function fetchPlan(): Promise<PlanState> {
  const { data, error, response } = await officeApi.GET("/plans/current", { cache: "no-store" });
  if (!data) throw failure(error, response, PLAN_UNAVAILABLE);
  return data;
}

export async function refreshPlan(): Promise<PlanState> {
  const { data, error, response } = await officeApi.POST("/plans/refresh");
  if (!data) throw failure(error, response, PLAN_UNAVAILABLE);
  return data;
}

export async function fetchPlanOffers(channel: HubCheckoutChannel): Promise<PlanOffer[]> {
  const { data, error, response } = await officeApi.GET("/plan-offers", { params: { query: { channel } }, cache: "no-store" });
  if (!data) throw failure(error, response, PAYMENTS_UNAVAILABLE);
  return data.items;
}

export async function startPlanCheckout(offerId: string, channel: HubCheckoutChannel): Promise<{ id: string; url: string }> {
  const { data, error, response } = await officeApi.POST("/plan-checkouts", { body: { offerId, channel } });
  if (!data) throw failure(error, response, PAYMENTS_UNAVAILABLE);
  return data;
}

export async function fetchPlanCheckoutStatus(checkoutId: string): Promise<IntentStatus> {
  const { data, error, response } = await officeApi.GET("/plan-checkouts/{checkoutId}", { params: { path: { checkoutId } }, cache: "no-store" });
  if (!data) throw failure(error, response, PAYMENTS_UNAVAILABLE);
  return data.status;
}

export async function startPlanRestore(): Promise<string> {
  const { data, error, response } = await officeApi.POST("/plans/restore");
  if (!data) throw failure(error, response, PAYMENTS_UNAVAILABLE);
  return data.url;
}

export async function fetchPlayPurchaseIds(offerId: string | null): Promise<PlayPurchaseIds> {
  const { data, error, response } = await officeApi.POST("/google-play-purchase-ids", { body: { offerId } });
  if (!data) throw failure(error, response, PAYMENTS_UNAVAILABLE);
  return data;
}
