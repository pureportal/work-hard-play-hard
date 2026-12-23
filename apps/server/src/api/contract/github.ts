import { cursorQuery, operation, page, timestamp } from "@pureportal/api";
import { GITHUB_MAILROOM_VIEWS } from "@workhard/shared";
import * as z from "zod";
import { repositoryNameSchema } from "../../github/github-mailroom.js";
import { reference } from "./shared.js";

const TAG = "GitHub";
const AREA = "account";
const ADMINISTRATORS = "Only the owner and administrators can";
const CONNECTING = "Only the person connects and disconnects their GitHub account";
const TRAY = "The PR tray opens when you stand at it in the office";
const SETTINGS = "GitHub settings hold a client secret";
const REQUESTS = { limit: 40, windowMs: 60_000 };

const connection = z.object({
  configured: z.boolean().describe("Whether the office has set up GitHub."),
  connected: z.boolean().describe("Whether your GitHub account is connected."),
  needsReconnect: z.boolean(),
  login: z.string().nullable(),
  installationUrl: z.string().nullable().describe("GitHub page that manages which repositories the office can read."),
});

const repository = z.object({ fullName: z.string(), private: z.boolean() });

const pullRequest = z.object({
  number: z.number().int(),
  title: z.string(),
  url: z.string(),
  author: z.string().nullable(),
  draft: z.boolean(),
  state: z.enum(["open", "closed", "merged"]),
  reviewDecision: z.enum(["approved", "changes_requested", "review_required"]).nullable(),
  updatedAt: timestamp,
  mergedAt: timestamp.nullable(),
});

const settingsInput = z.strictObject({
  clientId: z.string().trim().max(128).describe("Client ID of the GitHub App; empty turns GitHub off."),
  clientSecret: z.string().trim().max(4096).optional().describe("Leave out to keep the saved secret of the same app."),
  appSlug: z.string().trim().max(100).describe("The app's name in its github.com/apps address."),
  redirectUri: z.string().trim().max(2048).describe("HTTPS address ending in /v1/github/callback."),
});
const settings = z.object({
  clientId: z.string(),
  appSlug: z.string(),
  redirectUri: z.string(),
  hasClientSecret: z.boolean(),
  encryptionReady: z.boolean().describe("Whether the server has the key that protects GitHub tokens."),
  needsApply: z.boolean().describe("Whether saved settings still have to be applied; save again to retry."),
});

export const githubContract = {
  getConnection: operation({
    method: "GET",
    path: "/github-connections/current",
    operationId: "get_github_connection",
    summary: "Get your GitHub connection",
    description: "Returns whether your GitHub account is connected and its login.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: CONNECTING,
  })
    .input(z.object({}))
    .output(connection),
  authorize: operation({
    method: "POST",
    path: "/github-connections/authorize",
    operationId: "authorize_github_connection",
    summary: "Connect GitHub",
    description: "Starts connecting your GitHub account and returns the GitHub page to open.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: CONNECTING,
    rateLimit: REQUESTS,
  })
    .input(z.object({ native: z.boolean().default(false).describe("True in the desktop and mobile apps, which open the page in a separate browser.") }))
    .output(z.object({ url: z.url() })),
  disconnect: operation({
    method: "DELETE",
    path: "/github-connections/current",
    operationId: "disconnect_github",
    summary: "Disconnect GitHub",
    description: "Disconnects your GitHub account from the office.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: CONNECTING,
    successStatus: 204,
    destructive: true,
  })
    .output(z.void()),
  listRepositories: operation({
    method: "GET",
    path: "/github-repositories",
    operationId: "list_github_repositories",
    summary: "List your GitHub repositories",
    description: "Lists the repositories your GitHub account can read, most recently updated first.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: TRAY,
    rateLimit: REQUESTS,
  })
    .input(z.object(cursorQuery))
    .output(page(repository)),
  getTray: operation({
    method: "GET",
    path: "/github-trays/{objectId}",
    operationId: "get_github_tray",
    summary: "Open a PR tray",
    description: "Returns a repository's pull requests, read with your GitHub account. You must stand at the PR tray.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: TRAY,
    rateLimit: REQUESTS,
  })
    .input(z.strictObject({
      objectId: reference("ID of the PR tray."),
      repository: repositoryNameSchema,
      view: z.enum(GITHUB_MAILROOM_VIEWS),
      cursor: z.string().min(1).max(256).optional(),
    }))
    .output(z.object({
      repository,
      pullRequests: z.array(pullRequest),
      total: z.number().int(),
      nextCursor: z.string().nullable(),
    })),
  getSettings: operation({
    method: "GET",
    path: "/github-settings",
    operationId: "get_github_settings",
    summary: "Get GitHub settings",
    description: `Returns the GitHub App the office uses, without its client secret. ${ADMINISTRATORS} read it.`,
    tag: TAG,
    area: "administration",
    access: "session",
    mcp: "excluded",
    reason: SETTINGS,
  })
    .input(z.object({}))
    .output(settings),
  updateSettings: operation({
    method: "PUT",
    path: "/github-settings",
    operationId: "update_github_settings",
    summary: "Change GitHub settings",
    description: `Sets the GitHub App the office uses, which disconnects everyone from the previous one. ${ADMINISTRATORS} change it.`,
    tag: TAG,
    area: "administration",
    access: "session",
    mcp: "excluded",
    reason: SETTINGS,
  })
    .input(settingsInput)
    .output(settings),
};
