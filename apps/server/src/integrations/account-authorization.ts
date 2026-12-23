import { randomBytes } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import type { MemberSession } from "../identity/viewers.js";

const LIFETIME_SECONDS = 600;

const callbackSchema = z.object({
  state: z.string().min(1).max(128),
  code: z.string().min(1).max(2048).optional(),
  error: z.string().max(128).optional(),
});

interface AccountService {
  readonly authorization: { consume: (state: string, cookie: string | undefined, userId: string, sessionId: string) => string };
  beginConnection: (userId: string, sessionId: string) => { state: string; url: string };
  completeConnection: (userId: string, code: string, verifier: string, sessionIsActive: () => Promise<boolean>) => Promise<void>;
}

export interface AccountAuthorizationOptions {
  provider: "spotify" | "github";
  name: string;
  service: AccountService;
  clientUrl: string;
  secureCookie: () => boolean;
  authenticate: (request: FastifyRequest) => Promise<MemberSession | null>;
}

interface BrowserAttempt {
  ticket: string | null;
  url: string;
  session: MemberSession;
  expiresAt: number;
}

export class AccountAuthorization {
  private readonly attempts = new Map<string, BrowserAttempt>();
  private readonly cookieName: string;
  private readonly callbackPath: string;

  constructor(app: FastifyInstance, private readonly options: AccountAuthorizationOptions) {
    this.cookieName = `whph_${options.provider}_state`;
    this.callbackPath = `/v1/${options.provider}/callback`;
    app.get<{ Querystring: { ticket?: string } }>(`/v1/${options.provider}/browser`, { logLevel: "silent" },
      (request, reply) => this.openBrowser(request.query.ticket, reply));
    app.get<{ Querystring: { state?: unknown } }>(this.callbackPath, { logLevel: "silent" },
      (request, reply) => this.finish(request, request.query.state, reply));
  }

  start(session: MemberSession, native: boolean): { url: string; cookie: string | null } {
    const { state, url } = this.options.service.beginConnection(session.userId, session.sessionId);
    return native
      ? { url: this.browserUrl(state, url, session), cookie: null }
      : { url, cookie: this.cookie(state, LIFETIME_SECONDS) };
  }

  private browserUrl(state: string, authorizationUrl: string, session: MemberSession): string {
    this.prune();
    for (const [key, attempt] of this.attempts) {
      if (attempt.session.userId === session.userId) this.attempts.delete(key);
    }
    const ticket = randomBytes(32).toString("base64url");
    this.attempts.set(state, { ticket, url: authorizationUrl, session, expiresAt: Date.now() + LIFETIME_SECONDS * 1_000 });
    const url = new URL(new URL(authorizationUrl).searchParams.get("redirect_uri")!);
    url.pathname = `/v1/${this.options.provider}/browser`;
    url.search = new URLSearchParams({ ticket }).toString();
    return url.toString();
  }

  private async openBrowser(ticket: string | undefined, reply: FastifyReply): Promise<FastifyReply> {
    protect(reply);
    this.prune();
    const entry = [...this.attempts].find(([, attempt]) => attempt.ticket && attempt.ticket === ticket);
    if (!entry || !await entry[1].session.isActive()) {
      return reply.code(400).type("text/plain").send("Connection expired. Return to the app and try again.");
    }
    const [state, attempt] = entry;
    attempt.ticket = null;
    return reply.header("set-cookie", this.cookie(state, LIFETIME_SECONDS)).redirect(attempt.url);
  }

  private async finish(request: FastifyRequest, state: unknown, reply: FastifyReply): Promise<FastifyReply> {
    protect(reply);
    this.prune();
    const { authenticate, clientUrl, name, provider } = this.options;
    const attempt = typeof state === "string" ? this.attempts.get(state) : undefined;
    const session = attempt ? attempt.session : await authenticate(request);
    if (!session) return reply.code(401).send({ code: "AUTH_REQUIRED", message: `Sign in and connect ${name} again.` });
    const outcome = await this.complete(request, session, attempt);
    reply.header("set-cookie", this.cookie("", 0));
    if (attempt) {
      return reply.type("text/plain").send(outcome === "connected"
        ? `${name} connected. Return to the app.`
        : `${name} was not connected. Return to the app to try again.`);
    }
    const returnUrl = new URL(clientUrl);
    returnUrl.searchParams.set(provider, outcome);
    return reply.redirect(returnUrl.toString());
  }

  private async complete(request: FastifyRequest, session: MemberSession, attempt: BrowserAttempt | undefined): Promise<"connected" | "cancelled" | "error"> {
    const { service } = this.options;
    try {
      const { state, code, error } = callbackSchema.parse(request.query);
      const cookie = this.readCookie(request);
      if (attempt) {
        if (attempt.ticket !== null || state !== cookie || !await session.isActive()) return "error";
        this.attempts.delete(state);
      }
      const verifier = service.authorization.consume(state, cookie, session.userId, session.sessionId);
      if (error === "access_denied") return "cancelled";
      if (!code || error) return "error";
      await service.completeConnection(session.userId, code, verifier, session.isActive);
      return "connected";
    } catch {
      return "error";
    }
  }

  private cookie(value: string, maxAge: number): string {
    return `${this.cookieName}=${value}; Path=${this.callbackPath}; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${this.options.secureCookie() ? "; Secure" : ""}`;
  }

  private readCookie(request: FastifyRequest): string | undefined {
    const prefix = `${this.cookieName}=`;
    return request.headers.cookie?.split(";").map((value) => value.trim()).find((value) => value.startsWith(prefix))?.slice(prefix.length);
  }

  private prune(): void {
    for (const [state, attempt] of this.attempts) {
      if (attempt.expiresAt <= Date.now()) this.attempts.delete(state);
    }
  }
}

function protect(reply: FastifyReply): void {
  reply.header("cache-control", "no-store").header("referrer-policy", "no-referrer");
}
