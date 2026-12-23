import { cursorQuery, money, operation, page, timestamp } from "@pureportal/api";
import { PLANS } from "@pureportal/billing-catalog";
import * as z from "zod";
import { HUB_CHECKOUT_CHANNELS } from "../../billing/billing.js";

const TAG = "Plan";
const AREA = "administration";
const PAYING = "Buying and paying for a plan happens in the app";
const ADMINISTRATORS = "Only the owner and administrators can";

const channel = z.enum(HUB_CHECKOUT_CHANNELS).describe("Where the app was installed from: web or msstore.");
const offerId = z.string().min(1).max(200);

const plan = z.object({
  plan: z.enum(PLANS),
  entitlements: z.array(z.string()).describe("Features the plan includes."),
  limits: z.record(z.string(), z.number().int().nullable()).describe("Usage limits; null means unlimited."),
  validUntil: timestamp.nullable(),
});

const offer = z.object({
  offerId: z.string(),
  plan: z.string(),
  kind: z.enum(["subscription", "one_time"]),
  interval: z.enum(["month", "year"]).nullable(),
  price: money,
});

export const planContract = {
  get: operation({
    method: "GET",
    path: "/plans/current",
    operationId: "get_plan",
    summary: "Get the plan",
    description: "Returns the office's plan with the features and limits it includes.",
    tag: TAG,
    area: AREA,
    synonyms: ["subscription", "billing", "upgrade", "member limit"],
  })
    .input(z.object({}))
    .output(plan),
  refresh: operation({
    method: "POST",
    path: "/plans/refresh",
    operationId: "refresh_plan",
    summary: "Refresh the plan",
    description: `Reloads the office's plan from billing after a purchase. ${ADMINISTRATORS} refresh it.`,
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: PAYING,
  })
    .output(plan),
  restore: operation({
    method: "POST",
    path: "/plans/restore",
    operationId: "restore_plan",
    summary: "Restore a purchase",
    description: `Starts moving an earlier purchase to this office and returns the page to open. ${ADMINISTRATORS} restore one.`,
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: PAYING,
  })
    .output(z.object({ url: z.url() })),
  listOffers: operation({
    method: "GET",
    path: "/plan-offers",
    operationId: "list_plan_offers",
    summary: "List plan offers",
    description: `Lists the paid plans the office can buy, with prices. ${ADMINISTRATORS} list them.`,
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: PAYING,
  })
    .input(z.object({ channel, ...cursorQuery }))
    .output(page(offer)),
  startCheckout: operation({
    method: "POST",
    path: "/plan-checkouts",
    operationId: "start_plan_checkout",
    summary: "Start a plan checkout",
    description: `Starts paying for a plan offer and returns the checkout page to open. ${ADMINISTRATORS} buy a plan.`,
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: PAYING,
    successStatus: 201,
  })
    .input(z.object({ offerId, channel }))
    .output(z.object({ id: z.string(), url: z.url() })),
  getCheckout: operation({
    method: "GET",
    path: "/plan-checkouts/{checkoutId}",
    operationId: "get_plan_checkout",
    summary: "Get a plan checkout",
    description: `Returns whether a plan checkout is still open, completed or ended. ${ADMINISTRATORS} read it.`,
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: PAYING,
  })
    .input(z.object({ checkoutId: z.string().min(1).max(200) }))
    .output(z.object({ status: z.enum(["open", "checkout", "completed", "expired", "refused", "refunded"]) })),
  createPlayPurchaseIds: operation({
    method: "POST",
    path: "/google-play-purchase-ids",
    operationId: "create_google_play_purchase_ids",
    summary: "Create Google Play purchase IDs",
    description: `Returns the IDs the Android app passes to Google Play so a purchase belongs to this office. A null offer restores earlier purchases. ${ADMINISTRATORS} buy a plan.`,
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: PAYING,
  })
    .input(z.object({ offerId: offerId.nullable() }))
    .output(z.object({ obfuscatedAccountId: z.string(), obfuscatedProfileId: z.string(), binding: z.string() })),
};
