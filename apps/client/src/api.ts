import type { Methods } from "@pureportal/auth-react";
import type {
  GameGuideState,
  GameGuideStatus,
  BootstrapData,
  ChatMessage,
  CharacterAppearance,
  Conversation,
  CorporateIdentity,
  CorporateIdentitySettings,
  Member,
  RegistrationSettings,
  SessionState,
  SignInConnection,
  SignInConnectionUpdate,
  ApprovalRates,
  SpotifyStatus,
  SpotifyAdminSettings,
  SpotifyAppSettings,
  GitHubStatus,
  GitHubAdminSettings,
  GitHubAppSettingsUpdate,
  GitHubRepositories,
  GitHubMailroom,
  GitHubMailroomView,
} from "@workhard/shared";
import type { IntentStatus, PlanState } from "@pureportal/billing-react";
import { resolveServerUrl } from "./server-url";
import { isNativeClient } from "./native-client";
import { nativeAccessToken } from "./identity/native-auth";
import type { HubCheckoutChannel, PlanOffer, PlayPurchaseIds } from "./billing/billing-channel";

const REQUEST_TIMEOUT_MS = 10_000;
const PLAN_REQUEST_TIMEOUT_MS = 30_000;
const PAYMENTS_UNAVAILABLE = "Payments are unavailable right now. Try again later.";
const UPLOAD_TIMEOUT_MS = 45_000;
const SPOTIFY_REQUEST_TIMEOUT_MS = 30_000;

export class ConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectionError";
  }
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export class StepUpRequiredError extends ApiError {
  constructor(readonly methods: Methods) {
    super("Confirm it's you, then try again.", 403, "STEP_UP_REQUIRED");
    this.name = "StepUpRequiredError";
  }
}

export function isConnectionError(error: unknown): error is ConnectionError | ApiError {
  return error instanceof ConnectionError
    || (error instanceof ApiError && [408, 502, 503, 504].includes(error.status));
}

export async function fetchSession(): Promise<SessionState> {
  return readResponse<SessionState>(await fetchWithTimeout("/v1/session", { cache: "no-store" }));
}

export async function fetchServerVersion(signal: AbortSignal): Promise<string> {
  const response = await fetchWithTimeout("/v1/version", { cache: "no-store", signal });
  const { version } = await readResponse<{ version: string }>(response);
  return version;
}

export async function fetchBootstrap(): Promise<BootstrapData> {
  const response = await fetchWithTimeout("/v1/bootstrap", { cache: "no-store" });
  return readResponse<BootstrapData>(response, "Office could not be loaded.");
}

export async function fetchGameGuideState(): Promise<GameGuideState> {
  return readResponse<GameGuideState>(await fetchWithTimeout("/v1/me/game-guide", { cache: "no-store" }));
}

export async function saveGameGuideStatus(status: GameGuideStatus): Promise<GameGuideState> {
  return readResponse<GameGuideState>(await fetchWithTimeout("/v1/me/game-guide", {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ status }), keepalive: true,
  }));
}

export async function fetchSpotifyStatus(): Promise<SpotifyStatus> {
  return readResponse<SpotifyStatus>(await fetchWithTimeout("/v1/spotify", { cache: "no-store" }));
}

export async function fetchSpotifyAdminSettings(): Promise<SpotifyAdminSettings> {
  return readResponse<SpotifyAdminSettings>(await fetchWithTimeout("/v1/admin/spotify", { cache: "no-store" }));
}

export async function updateSpotifyAdminSettings(settings: SpotifyAppSettings): Promise<SpotifyAdminSettings> {
  return readResponse<SpotifyAdminSettings>(await fetchWithTimeout("/v1/admin/spotify", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings),
  }));
}

export async function fetchGitHubStatus(): Promise<GitHubStatus> {
  return readResponse<GitHubStatus>(await fetchWithTimeout("/v1/github", { cache: "no-store" }));
}

export async function fetchGitHubAdminSettings(): Promise<GitHubAdminSettings> {
  return readResponse<GitHubAdminSettings>(await fetchWithTimeout("/v1/admin/github", { cache: "no-store" }));
}

export async function updateGitHubAdminSettings(settings: GitHubAppSettingsUpdate): Promise<GitHubAdminSettings> {
  return readResponse<GitHubAdminSettings>(await fetchWithTimeout("/v1/admin/github", {
    method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings),
  }, 35_000));
}

export async function connectGitHub(): Promise<string> {
  const response = await fetchWithTimeout("/v1/github/connect", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native: isNativeClient() }),
  });
  return (await readResponse<{ url: string }>(response)).url;
}

export async function disconnectGitHub(): Promise<GitHubStatus> {
  return readResponse<GitHubStatus>(await fetchWithTimeout("/v1/github", { method: "DELETE" }));
}

export async function fetchGitHubRepositories(page: number, signal?: AbortSignal): Promise<GitHubRepositories> {
  return readResponse<GitHubRepositories>(await fetchWithTimeout(`/v1/github/repositories?page=${page}`, { cache: "no-store", ...(signal ? { signal } : {}) }, 35_000));
}

export async function fetchGitHubMailroom(objectId: string, repository: string, view: GitHubMailroomView, cursor: string | null, signal?: AbortSignal): Promise<GitHubMailroom> {
  const query = new URLSearchParams({ repository, view, ...(cursor ? { cursor } : {}) });
  return readResponse<GitHubMailroom>(await fetchWithTimeout(`/v1/github/trays/${encodeURIComponent(objectId)}?${query}`, { cache: "no-store", ...(signal ? { signal } : {}) }, 35_000));
}

export async function connectSpotify(): Promise<string> {
  const response = await fetchWithTimeout("/v1/spotify/connect", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ native: isNativeClient() }),
  });
  return (await readResponse<{ url: string }>(response)).url;
}

export async function disconnectSpotify(): Promise<SpotifyStatus> {
  return readResponse<SpotifyStatus>(await fetchWithTimeout("/v1/spotify", { method: "DELETE" }, SPOTIFY_REQUEST_TIMEOUT_MS));
}

export async function setSpotifySharing(sharing: boolean): Promise<SpotifyStatus> {
  return readResponse<SpotifyStatus>(await fetchWithTimeout("/v1/spotify/sharing", {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ sharing }),
  }, SPOTIFY_REQUEST_TIMEOUT_MS));
}

export async function setSpotifyJam(url: string | null): Promise<SpotifyStatus> {
  return readResponse<SpotifyStatus>(await fetchWithTimeout("/v1/spotify/jam", {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ url }),
  }));
}

export async function playSpotifySong(targetUserId: string, trackId: string): Promise<void> {
  await readResponse(await fetchWithTimeout("/v1/spotify/play", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ targetUserId, trackId }),
  }, SPOTIFY_REQUEST_TIMEOUT_MS));
}

export async function fetchMemberAccount(memberId: string): Promise<{ userId: string }> {
  return readResponse<{ userId: string }>(
    await fetchWithTimeout(`/v1/admin/members/${encodeURIComponent(memberId)}/account`, { cache: "no-store" }),
    "Role could not be changed. Try again.",
  );
}

export async function fetchSignInConnection(): Promise<SignInConnection | null> {
  return (await readResponse<{ connection: SignInConnection | null }>(await fetchWithTimeout("/v1/admin/sign-in-connection", { cache: "no-store" }))).connection;
}

export async function saveSignInConnection(connection: SignInConnectionUpdate): Promise<void> {
  await readResponse(await fetchWithTimeout("/v1/admin/sign-in-connection", {
    method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(connection),
  }, 30_000), "Sign-in provider could not be saved.");
}

export async function removeSignInConnection(): Promise<void> {
  await readResponse(await fetchWithTimeout("/v1/admin/sign-in-connection", { method: "DELETE" }), "Sign-in provider could not be removed.");
}

export async function fetchProtectedImage(path: string, signal: AbortSignal): Promise<Blob> {
  const response = await fetchWithTimeout(path, { signal }, UPLOAD_TIMEOUT_MS);
  if (!response.ok) throw new ApiError("Image could not load.", response.status);
  return response.blob();
}

export async function fetchRegistrationSettings(): Promise<RegistrationSettings> {
  return readResponse<RegistrationSettings>(await fetchWithTimeout("/v1/admin/registration-settings"), "Registration settings could not load.");
}

export async function fetchApprovalRates(): Promise<ApprovalRates> {
  return readResponse<ApprovalRates>(await fetchWithTimeout("/v1/admin/approval-rates"), "Approval rates could not load.");
}

export async function updateApprovalRates(rates: ApprovalRates): Promise<ApprovalRates> {
  const response = await fetchWithTimeout("/v1/admin/approval-rates", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(rates),
  });
  return readResponse<ApprovalRates>(response, "Approval rates could not be saved.");
}

export async function updateRegistrationSettings(settings: RegistrationSettings): Promise<RegistrationSettings> {
  const response = await fetchWithTimeout("/v1/admin/registration-settings", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(settings),
  });
  return readResponse<RegistrationSettings>(response, "Registration settings could not be saved.");
}

export async function updateCorporateIdentity(settings: CorporateIdentitySettings): Promise<CorporateIdentity> {
  const response = await fetchWithTimeout("/v1/admin/corporate-identity", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(settings),
  });
  return readResponse<CorporateIdentity>(response, "Corporate identity could not be saved.");
}

export async function uploadCorporateLogo(file: File): Promise<CorporateIdentity> {
  const response = await fetchWithTimeout("/v1/admin/corporate-identity/logo", {
    method: "PUT",
    headers: { "content-type": file.type },
    body: file,
  }, UPLOAD_TIMEOUT_MS);
  return readResponse<CorporateIdentity>(response, "Logo could not be updated.");
}

export async function removeCorporateLogo(): Promise<CorporateIdentity> {
  const response = await fetchWithTimeout("/v1/admin/corporate-identity/logo", { method: "DELETE" });
  return readResponse<CorporateIdentity>(response, "Logo could not be removed.");
}

export async function fetchPlan(): Promise<PlanState> {
  return readResponse<PlanState>(await fetchWithTimeout("/v1/plan", { cache: "no-store" }), "Plan could not load.");
}

export async function refreshPlan(): Promise<PlanState> {
  return readResponse<PlanState>(await fetchWithTimeout("/v1/plan/refresh", { method: "POST" }, PLAN_REQUEST_TIMEOUT_MS), "Plan could not load.");
}

export async function fetchPlanOffers(channel: HubCheckoutChannel): Promise<PlanOffer[]> {
  const response = await fetchWithTimeout(`/v1/plan/offers?channel=${channel}`, { cache: "no-store" }, PLAN_REQUEST_TIMEOUT_MS);
  return (await readResponse<{ offers: PlanOffer[] }>(response, PAYMENTS_UNAVAILABLE)).offers;
}

export async function startPlanCheckout(offerId: string, channel: HubCheckoutChannel): Promise<{ intentId: string; url: string }> {
  const response = await fetchWithTimeout("/v1/plan/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ offerId, channel }),
  }, PLAN_REQUEST_TIMEOUT_MS);
  return readResponse(response, PAYMENTS_UNAVAILABLE);
}

export async function fetchPlanCheckoutStatus(intentId: string): Promise<IntentStatus> {
  const response = await fetchWithTimeout(`/v1/plan/checkout/${encodeURIComponent(intentId)}`, { cache: "no-store" }, PLAN_REQUEST_TIMEOUT_MS);
  return (await readResponse<{ status: IntentStatus }>(response, PAYMENTS_UNAVAILABLE)).status;
}

export async function startPlanRestore(): Promise<{ url: string }> {
  return readResponse(await fetchWithTimeout("/v1/plan/restore", { method: "POST" }, PLAN_REQUEST_TIMEOUT_MS), PAYMENTS_UNAVAILABLE);
}

export async function fetchPlayPurchaseIds(offerId: string | null): Promise<PlayPurchaseIds> {
  const response = await fetchWithTimeout("/v1/plan/google-play/purchase-ids", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ offerId }),
  }, PLAN_REQUEST_TIMEOUT_MS);
  return readResponse(response, PAYMENTS_UNAVAILABLE);
}

export async function uploadChatImage(conversationId: string, file: File): Promise<ChatMessage> {
  const response = await fetchWithTimeout(`/v1/conversations/${encodeURIComponent(conversationId)}/images`, {
    method: "POST",
    headers: {
      "content-type": file.type,
      "x-file-name": encodeURIComponent(file.name),
    },
    body: file,
  }, UPLOAD_TIMEOUT_MS);
  return readResponse<ChatMessage>(response, "Image could not be sent.");
}

export async function uploadWhiteboardImage(objectId: string, file: File): Promise<string> {
  const response = await fetchWithTimeout(`/v1/whiteboards/${encodeURIComponent(objectId)}/images`, {
    method: "POST",
    headers: { "content-type": file.type },
    body: file,
  }, UPLOAD_TIMEOUT_MS);
  const result = await readResponse<{ url: string }>(response, "Image could not be uploaded. Try again.");
  return result.url;
}

export async function updatePlayerCharacter(appearance: CharacterAppearance): Promise<Member> {
  const response = await fetchWithTimeout("/v1/members/me/character", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(appearance),
  });
  return readResponse<Member>(response, "Character could not be saved. Try again.");
}

export async function createDirectConversation(targetUserId: string): Promise<Conversation> {
  const response = await fetchWithTimeout("/v1/conversations/direct", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ targetUserId }),
  });
  return readResponse<Conversation>(response, "Conversation could not be opened.");
}

async function readResponse<T>(response: Response, fallback = "Request failed."): Promise<T> {
  if (response.ok) {
    try {
      return await response.json() as T;
    } catch {
      throw new Error("Server returned an invalid response.");
    }
  }
  const error = await response.json().catch(() => undefined) as { code?: string; message?: string; error?: string; methods?: Methods } | undefined;
  if (error?.error === "step_up_required" && error.methods) throw new StepUpRequiredError(error.methods);
  throw new ApiError(error?.message ?? fallback, response.status, error?.code);
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const sourceSignal = init.signal;
  let timedOut = false;
  const abortFromSource = () => controller.abort(sourceSignal?.reason);
  if (sourceSignal?.aborted) {
    abortFromSource();
  } else {
    sourceSignal?.addEventListener("abort", abortFromSource, { once: true });
  }
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const requestUrl = typeof input === "string" && input.startsWith("/") ? resolveServerUrl(input) : input;
    const native = isNativeClient();
    const headers = new Headers(init.headers);
    const token = native ? await nativeAccessToken() : null;
    if (token) headers.set("authorization", `Bearer ${token}`);
    return await fetch(requestUrl, {
      ...init,
      headers,
      credentials: native ? "omit" : "include",
      signal: controller.signal,
    });
  } catch (error) {
    if (sourceSignal?.aborted) {
      throw error;
    }
    if (timedOut) {
      throw new ConnectionError("Request timed out.");
    }
    if (!navigator.onLine) {
      throw new ConnectionError("Connection unavailable.");
    }
    throw new ConnectionError("Server could not be reached.");
  } finally {
    window.clearTimeout(timeout);
    sourceSignal?.removeEventListener("abort", abortFromSource);
  }
}
