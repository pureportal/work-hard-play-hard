import createClient from "openapi-fetch";
import { requestServer } from "../server-request";
import type { components, paths } from "./schema";

const REQUEST_TIMEOUT_MS = 45_000;

export type Problem = components["schemas"]["Problem"];

export class OfficeApiError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string) {
    super(message);
    this.name = "OfficeApiError";
  }
}

async function send(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const body = request.method === "GET" || request.method === "HEAD" ? null : await request.arrayBuffer();
  return requestServer(`${url.pathname}${url.search}`, {
    method: request.method,
    headers: request.headers,
    body,
    keepalive: request.keepalive,
    signal: request.signal,
  }, REQUEST_TIMEOUT_MS);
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
