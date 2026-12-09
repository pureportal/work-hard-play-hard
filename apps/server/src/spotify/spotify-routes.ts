import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { RateLimiter } from "../security/rate-limiter.js";
import { BrowserAuthorization, connectionRequestSchema } from "../integrations/browser-authorization.js";
import { SpotifyError } from "./spotify-client.js";
import type { SpotifyService } from "./spotify-service.js";

const callbackSchema = z.object({ state: z.string().min(1).max(128), code: z.string().max(2048).optional(), error: z.string().max(128).optional() });
const sharingSchema = z.object({ sharing: z.boolean() }).strict();
const jamSchema = z.object({ url: z.string().trim().min(1).max(1024).nullable() }).strict();
const playSchema = z.object({ targetUserId: z.string().min(1).max(255), trackId: z.string().regex(/^[a-zA-Z0-9]{22}$/) }).strict();
const COOKIE = "whph_spotify_state";

export async function registerSpotifyRoutes(app: FastifyInstance, options: {
  service: SpotifyService;
  clientUrl: string;
  authenticate: (request: FastifyRequest) => Promise<{ userId: string; sessionId: string } | undefined>;
}): Promise<void> {
  const browserAuthorization = new BrowserAuthorization(app, "spotify");
  await app.register(async (routes) => {
    const limiter = new RateLimiter();
    routes.addHook("onRequest", async (request, reply) => {
      reply.header("cache-control", "no-store").header("referrer-policy", "no-referrer");
      if (request.routeOptions.url === "/v1/spotify/callback"
        && browserAuthorization.has((request.query as { state?: unknown }).state)) return;
      const session = await options.authenticate(request);
      if (!session) return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in and connect Spotify again." });
      if (request.method !== "GET") {
        if (request.method !== "DELETE" && request.headers["content-type"]?.split(";")[0] !== "application/json") {
          return reply.code(415).send({ code: "JSON_REQUIRED", message: "Send a JSON request." });
        }
        const retryAfter = limiter.consume("spotify", session.userId, 20, 60_000);
        if (retryAfter) return reply.code(429).header("retry-after", String(retryAfter)).send({ code: "RATE_LIMITED", message: "Too many attempts. Try again shortly." });
      }
    });
    routes.setErrorHandler((error, request, reply) => {
      if (error instanceof SpotifyError) return reply.code(error.status).send({ code: error.code, message: error.message });
      if (error instanceof z.ZodError) return reply.code(400).send({ code: "SPOTIFY_INPUT_INVALID", message: "Check the Spotify settings and try again." });
      request.log.error({ err: error }, "Spotify request failed");
      return reply.code(500).send({ code: "SPOTIFY_FAILED", message: "Spotify settings could not be saved. Try again." });
    });

    routes.get("/v1/spotify", async (request) => options.service.status((await options.authenticate(request))!.userId));
    routes.post("/v1/spotify/connect", { logLevel: "silent" }, async (request, reply) => {
      const session = (await options.authenticate(request))!;
      const { native } = connectionRequestSchema.parse(request.body);
      const result = options.service.beginConnection(session.userId, session.sessionId);
      if (native) return { url: browserAuthorization.begin(result, session,
        async () => (await options.authenticate(request))?.sessionId === session.sessionId) };
      const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
      reply.header("set-cookie", `${COOKIE}=${result.state}; Path=/v1/spotify/callback; HttpOnly; SameSite=Lax; Max-Age=600${secure}`);
      return { url: result.url };
    });
    routes.get("/v1/spotify/callback", { logLevel: "silent" }, async (request, reply) => {
      const returnUrl = new URL(options.clientUrl);
      const native = browserAuthorization.has((request.query as { state?: unknown }).state);
      try {
        const query = callbackSchema.parse(request.query);
        const cookie = request.headers.cookie?.split(";").map((value) => value.trim()).find((value) => value.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
        const browser = native ? await browserAuthorization.consume(query.state, cookie) : undefined;
        const session = browser ? browser.session : (await options.authenticate(request))!;
        const verifier = options.service.authorization.consume(query.state, cookie, session.userId, session.sessionId);
        if (query.error === "access_denied") returnUrl.searchParams.set("spotify", "cancelled");
        else {
          if (!query.code || query.error) throw new Error("Spotify authorization failed");
          await options.service.completeConnection(session.userId, query.code, verifier,
            browser ? browser.isActive : async () => (await options.authenticate(request))?.sessionId === session.sessionId);
          returnUrl.searchParams.set("spotify", "connected");
        }
      } catch {
        returnUrl.searchParams.set("spotify", "error");
      }
      const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
      reply.header("set-cookie", `${COOKIE}=; Path=/v1/spotify/callback; HttpOnly; SameSite=Lax; Max-Age=0${secure}`);
      if (native) return reply.type("text/plain").send(returnUrl.searchParams.get("spotify") === "connected"
        ? "Spotify connected. Return to the app."
        : "Spotify was not connected. Return to the app to try again.");
      return reply.redirect(returnUrl.toString());
    });
    routes.delete("/v1/spotify", async (request) => options.service.disconnect((await options.authenticate(request))!.userId));
    routes.put("/v1/spotify/sharing", async (request) => options.service.setSharing((await options.authenticate(request))!.userId, sharingSchema.parse(request.body).sharing));
    routes.put("/v1/spotify/jam", async (request) => options.service.setJam((await options.authenticate(request))!.userId, jamSchema.parse(request.body).url));
    routes.post("/v1/spotify/play", async (request) => {
      const body = playSchema.parse(request.body);
      await options.service.playSameSong((await options.authenticate(request))!.userId, body.targetUserId, body.trackId);
      return { played: true };
    });
  });
}
