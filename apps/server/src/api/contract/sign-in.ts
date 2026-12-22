import { operation } from "@pureportal/api";
import type { SignInProviderTemplate } from "@workhard/shared";
import * as z from "zod";

const SIGN_IN_REASON = "Sign-in providers hold a client secret and decide how people sign in";

export const SIGN_IN_TEMPLATES = ["entra", "google_workspace", "okta", "keycloak", "authentik", "generic"] as const satisfies readonly SignInProviderTemplate[];

const signInConnection = z.object({
  template: z.enum(SIGN_IN_TEMPLATES),
  issuer: z.url().max(512),
  clientId: z.string().trim().min(1).max(256),
  newAccountRole: z.enum(["member", "guest"]).nullable().describe("The role of people who sign in for the first time; null lets only invited people in."),
});

export const signInContract = {
  getConnection: operation({
    method: "GET",
    path: "/sign-in-connections/current",
    operationId: "get_sign_in_connection",
    summary: "Get the sign-in provider",
    description: "Returns the company sign-in provider people use instead of a password, without its client secret. Only the owner can read it.",
    tag: "Sign-in connections",
    area: "administration",
    access: "session",
    mcp: "excluded",
    reason: SIGN_IN_REASON,
  })
    .input(z.object({}))
    .output(signInConnection),
  saveConnection: operation({
    method: "PUT",
    path: "/sign-in-connections/current",
    operationId: "save_sign_in_connection",
    summary: "Connect a sign-in provider",
    description: "Connects or replaces the company sign-in provider. A null client secret keeps the saved one for the same provider. Only the owner can change it, after confirming it's them.",
    tag: "Sign-in connections",
    area: "administration",
    access: "session",
    mcp: "excluded",
    reason: SIGN_IN_REASON,
  })
    .input(signInConnection.extend({ clientSecret: z.string().min(1).max(1024).nullable() }).strict())
    .output(signInConnection),
  removeConnection: operation({
    method: "DELETE",
    path: "/sign-in-connections/current",
    operationId: "remove_sign_in_connection",
    summary: "Remove the sign-in provider",
    description: "Disconnects the company sign-in provider; people sign in with their other methods. Only the owner can change it, after confirming it's them.",
    tag: "Sign-in connections",
    area: "administration",
    access: "session",
    mcp: "excluded",
    reason: SIGN_IN_REASON,
    successStatus: 204,
  })
    .output(z.void()),
  stepUpMethods: operation({
    method: "GET",
    path: "/step-up-methods",
    operationId: "get_step_up_methods",
    summary: "Get your confirmation methods",
    description: "Returns the ways you can confirm it's you before a protected change: passkey, password or an emailed code.",
    tag: "Step-up methods",
    area: "account",
    access: "session",
    mcp: "excluded",
    reason: "Confirming who you are stays with the person",
  })
    .input(z.object({}))
    .output(z.object({ passkey: z.boolean(), password: z.boolean(), email: z.boolean() })),
};
