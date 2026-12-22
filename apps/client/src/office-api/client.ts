import createClient from "openapi-fetch";
import { nativeAccessToken } from "../identity/native-auth";
import { isNativeClient } from "../native-client";
import { resolveServerUrl } from "../server-url";
import type { components, paths } from "./schema";

export type Problem = components["schemas"]["Problem"];

export class OfficeApiError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string) {
    super(message);
    this.name = "OfficeApiError";
  }
}

async function send(request: Request): Promise<Response> {
  const native = isNativeClient();
  const url = new URL(request.url);
  const headers = new Headers(request.headers);
  const token = native ? await nativeAccessToken() : null;
  if (token) headers.set("authorization", `Bearer ${token}`);
  const body = request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer();
  return fetch(resolveServerUrl(`${url.pathname}${url.search}`), {
    method: request.method,
    headers,
    body,
    credentials: native ? "omit" : "include",
    keepalive: request.keepalive,
    signal: request.signal,
  });
}

export function imageForm({ image }: { image: Blob }): FormData {
  const form = new FormData();
  form.set("image", image);
  return form;
}

export const officeApi = createClient<paths>({ baseUrl: `${window.location.origin}/api/v1`, fetch: send });

export function failure(error: Problem | undefined, response: Response, fallback: string): OfficeApiError {
  return new OfficeApiError(error?.detail ?? fallback, response.status, error?.reason);
}
