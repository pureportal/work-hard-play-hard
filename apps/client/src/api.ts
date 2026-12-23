import type { BootstrapData, SessionState } from "@workhard/shared";
import { ConnectionError, requestServer } from "./server-request";

const REQUEST_TIMEOUT_MS = 10_000;
const IMAGE_TIMEOUT_MS = 45_000;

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

export function isConnectionError(error: unknown): error is ConnectionError | ApiError {
  return error instanceof ConnectionError
    || (error instanceof ApiError && [408, 502, 503, 504].includes(error.status));
}

export async function fetchSession(): Promise<SessionState> {
  return read<SessionState>("/v1/session");
}

export async function fetchServerVersion(signal: AbortSignal): Promise<string> {
  const { version } = await read<{ version: string }>("/v1/version", undefined, signal);
  return version;
}

export async function fetchBootstrap(): Promise<BootstrapData> {
  return read<BootstrapData>("/v1/bootstrap", "Office could not be loaded.");
}

export async function fetchMemberAccount(memberId: string): Promise<{ userId: string }> {
  return read<{ userId: string }>(`/v1/admin/members/${encodeURIComponent(memberId)}/account`, "Role could not be changed. Try again.");
}

export async function fetchProtectedImage(path: string, signal: AbortSignal): Promise<Blob> {
  const response = await requestServer(path, { signal }, IMAGE_TIMEOUT_MS);
  if (!response.ok) throw new ApiError("Image could not load.", response.status);
  return response.blob();
}

async function read<T>(path: string, fallback = "Request failed.", signal?: AbortSignal): Promise<T> {
  const response = await requestServer(path, { cache: "no-store", ...(signal ? { signal } : {}) }, REQUEST_TIMEOUT_MS);
  if (response.ok) {
    try {
      return await response.json() as T;
    } catch {
      throw new Error("Server returned an invalid response.");
    }
  }
  const error = await response.json().catch(() => undefined) as { code?: string; message?: string } | undefined;
  throw new ApiError(error?.message ?? fallback, response.status, error?.code);
}
