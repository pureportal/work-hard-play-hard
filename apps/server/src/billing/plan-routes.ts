import { HubError, PAYMENTS_UNAVAILABLE_MESSAGE, PaymentsUnavailableError, type EntitlementSnapshot } from "@pureportal/billing";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { HUB_CHECKOUT_CHANNELS, type Billing } from "./billing.js";

const channelSchema = z.object({ channel: z.enum(HUB_CHECKOUT_CHANNELS) }).strict();
const checkoutSchema = z.object({ offerId: z.string().min(1).max(200), channel: z.enum(HUB_CHECKOUT_CHANNELS) }).strict();
const intentSchema = z.object({ intentId: z.string().min(1).max(200) }).strict();
const playSchema = z.object({ offerId: z.string().min(1).max(200).nullable() }).strict();

export function planView(snapshot: EntitlementSnapshot) {
  return {
    plan: snapshot.plan,
    entitlements: snapshot.entitlements,
    limits: snapshot.limits,
    validUntil: snapshot.validUntil?.toISOString() ?? null,
  };
}

export function registerPlanRoutes(app: FastifyInstance, options: {
  billing: Billing;
  clientUrl: string;
  authenticate: (request: FastifyRequest) => Promise<string | undefined>;
  canManage: (userId: string) => boolean;
}): void {
  const { billing } = options;
  app.register(async (routes) => {
    routes.addHook("onRequest", async (request, reply) => {
      reply.header("cache-control", "no-store");
      const userId = await options.authenticate(request);
      if (!userId) return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to continue." });
      if (request.routeOptions.url !== "/v1/plan" && !options.canManage(userId)) {
        return reply.code(403).send({ code: "FORBIDDEN", message: "Server administrator access is required." });
      }
    });
    routes.setErrorHandler((error, request, reply) => sendBillingError(request, reply, error));

    routes.get("/v1/plan", async () => planView(billing.snapshot()));
    routes.post("/v1/plan/refresh", async () => planView(await billing.refreshIfRegistered()));
    routes.get("/v1/plan/offers", async (request) => {
      const { channel } = channelSchema.parse(request.query);
      const offers = await billing.offers(channel);
      return {
        offers: offers.map((offer) => ({ offerId: offer.id, plan: offer.plan, kind: offer.kind, interval: offer.interval, price: offer.price })),
      };
    });
    routes.post("/v1/plan/checkout", async (request) => {
      const { offerId, channel } = checkoutSchema.parse(request.body);
      const intent = await billing.checkout(offerId, channel, options.clientUrl);
      return { intentId: intent.id, url: intent.url };
    });
    routes.get("/v1/plan/checkout/:intentId", async (request) => {
      const { intentId } = intentSchema.parse(request.params);
      const intent = await billing.checkoutStatus(intentId);
      return { status: intent.status };
    });
    routes.post("/v1/plan/restore", async () => ({ url: await billing.restore(options.clientUrl) }));
    routes.post("/v1/plan/google-play/purchase-ids", async (request) => {
      const { offerId } = playSchema.parse(request.body);
      const ids = await billing.playPurchaseIds(offerId);
      return { obfuscatedAccountId: ids.obfuscatedAccountId, obfuscatedProfileId: ids.obfuscatedProfileId, binding: ids.binding };
    });
  });
}

function sendBillingError(request: FastifyRequest, reply: FastifyReply, error: unknown): FastifyReply {
  if (error instanceof z.ZodError) return reply.code(400).send({ code: "PLAN_REQUEST_INVALID", message: "Check the request and try again." });
  if (error instanceof PaymentsUnavailableError) return reply.code(503).send({ code: "PAYMENTS_UNAVAILABLE", message: PAYMENTS_UNAVAILABLE_MESSAGE });
  if (error instanceof HubError && error.status < 500) return reply.code(409).send({ code: error.reason ?? error.code, message: error.message });
  request.log.error({ err: error }, "Plan request failed");
  return reply.code(503).send({ code: "PAYMENTS_UNAVAILABLE", message: PAYMENTS_UNAVAILABLE_MESSAGE });
}
