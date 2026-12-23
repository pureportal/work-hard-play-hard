import { nativeAccessToken } from "./identity/native-auth";
import { isNativeClient } from "./native-client";
import { resolveServerUrl } from "./server-url";

export class ConnectionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectionError";
  }
}

export async function requestServer(path: string, init: RequestInit, timeoutMs: number): Promise<Response> {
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
    const native = isNativeClient();
    const headers = new Headers(init.headers);
    const token = native ? await nativeAccessToken() : null;
    if (token) headers.set("authorization", `Bearer ${token}`);
    return await fetch(resolveServerUrl(path), {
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
