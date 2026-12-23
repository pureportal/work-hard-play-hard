import { implement, os } from "@orpc/server";
import { ApiError, guard, setLocation, type ApiContext } from "@pureportal/api";
import { HubError, PAYMENTS_UNAVAILABLE_MESSAGE, PaymentsUnavailableError, type EntitlementSnapshot } from "@pureportal/billing";
import { planContract } from "../api/contract/plan.js";
import type { Office } from "../api/office/office.js";
import { keyedPage } from "../api/office/paging.js";
import type { Billing } from "./billing.js";

const billingErrors = os.$context<ApiContext>().middleware(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error instanceof HubError && error.status < 500) {
      throw new ApiError("conflict", error.message, { reason: error.reason ?? error.code });
    }
    if (error instanceof HubError || error instanceof PaymentsUnavailableError) {
      throw new ApiError("unavailable", PAYMENTS_UNAVAILABLE_MESSAGE, { reason: "payments_unavailable" });
    }
    throw error;
  }
});

function planView(snapshot: EntitlementSnapshot) {
  return {
    plan: snapshot.plan,
    entitlements: [...snapshot.entitlements],
    limits: { ...snapshot.limits },
    validUntil: snapshot.validUntil?.toISOString() ?? null,
  };
}

export function planRouter(office: Office, { billing, clientUrl }: { billing: Billing; clientUrl: string }) {
  const plan = implement(planContract).$context<ApiContext>().use(guard).use(billingErrors);

  return implement(planContract).$context<ApiContext>().router({
    get: plan.get.handler(async ({ context }) => {
      await office.memberId(context);
      return planView(billing.snapshot());
    }),
    refresh: plan.refresh.handler(async ({ context }) => {
      await office.administratorId(context);
      return planView(await billing.refreshIfRegistered());
    }),
    restore: plan.restore.handler(async ({ context }) => {
      await office.administratorId(context);
      return { url: await billing.restore(clientUrl) };
    }),
    listOffers: plan.listOffers.handler(async ({ input, context }) => {
      await office.administratorId(context);
      const offers = await billing.offers(input.channel);
      const { items, nextCursor } = keyedPage([...offers.entries()], ([position]) => String(position).padStart(4, "0"), input);
      return {
        items: items.map(([, offer]) => ({
          offerId: offer.id,
          plan: offer.plan,
          kind: offer.kind,
          interval: offer.interval,
          price: offer.price!,
        })),
        nextCursor,
      };
    }),
    startCheckout: plan.startCheckout.handler(async ({ input, context }) => {
      await office.administratorId(context);
      const { id, url } = await billing.checkout(input.offerId, input.channel, clientUrl);
      setLocation(context, `/api/v1/plan-checkouts/${encodeURIComponent(id)}`);
      return { id, url };
    }),
    getCheckout: plan.getCheckout.handler(async ({ input, context }) => {
      await office.administratorId(context);
      return { status: (await billing.checkoutStatus(input.checkoutId)).status };
    }),
    createPlayPurchaseIds: plan.createPlayPurchaseIds.handler(async ({ input, context }) => {
      await office.administratorId(context);
      const { obfuscatedAccountId, obfuscatedProfileId, binding } = await billing.playPurchaseIds(input.offerId);
      return { obfuscatedAccountId, obfuscatedProfileId, binding };
    }),
  });
}
