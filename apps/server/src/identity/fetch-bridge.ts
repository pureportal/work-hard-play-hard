import { Readable } from "node:stream";
import type { ReadableStream as WebReadableStream } from "node:stream/web";
import type { ClientInfo } from "@pureportal/auth";
import type { FastifyReply, FastifyRequest } from "fastify";

export function toFetchRequest(request: FastifyRequest, publicOrigin: string): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(request.headers)) {
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else if (value !== undefined) headers.set(name, String(value));
  }
  const protocol = new URL(publicOrigin).protocol;
  const body = Buffer.isBuffer(request.body) && request.method !== "GET" && request.method !== "HEAD" ? request.body : undefined;
  return new Request(`${protocol}//${request.headers.host ?? "invalid"}${request.raw.url ?? request.url}`, {
    method: request.method,
    headers,
    ...(body ? { body: new Uint8Array(body) } : {}),
  });
}

export function clientInfo(request: FastifyRequest): ClientInfo {
  return { ip: request.ip ?? null, country: null };
}

export async function sendFetchResponse(reply: FastifyReply, response: Response): Promise<FastifyReply> {
  reply.code(response.status);
  for (const [name, value] of response.headers) {
    if (name !== "set-cookie") reply.header(name, value);
  }
  const cookies = response.headers.getSetCookie();
  if (cookies.length) reply.header("set-cookie", cookies);
  return reply.send(response.body ? Readable.fromWeb(response.body as WebReadableStream) : null);
}
