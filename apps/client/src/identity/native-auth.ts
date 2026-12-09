import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import { isNativeClient } from "../native-client";
import { resolveServerUrl } from "../server-url";

const SCOPE = "mcp:read mcp:write";
const SIGN_IN_TIMEOUT_MS = 10 * 60_000;
const EXPIRY_MARGIN_MS = 30_000;
const CALLBACK_PATH = "/callback";

interface TokenResponse {
  access_token: string;
  refresh_token: string;
  expires_in: number;
}

interface AccessToken {
  value: string;
  expiresAt: number;
}

let accessToken: AccessToken | null = null;
let refreshing: Promise<string | null> | null = null;

function resource(): string {
  return resolveServerUrl("/v1").replace(/\/$/, "");
}

function serverKey(): string {
  return new URL(resolveServerUrl("/")).origin;
}

function clientStorageKey(redirectUri: string): string {
  return `northstar.oauthClient:${serverKey()}:${redirectUri}`;
}

function base64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function randomValue(): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function challengeFor(verifier: string): Promise<string> {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier))));
}

async function postForm(path: string, values: Record<string, string>): Promise<Response> {
  return fetch(resolveServerUrl(path), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(values),
  });
}

async function registeredClient(redirectUri: string): Promise<string> {
  const stored = localStorage.getItem(clientStorageKey(redirectUri));
  if (stored) return stored;
  const response = await fetch(resolveServerUrl("/oauth/register"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: "Northstar", redirect_uris: [redirectUri], application_type: "native" }),
  });
  if (!response.ok) throw new Error("This server does not accept app sign-in.");
  const { client_id: clientId } = await response.json() as { client_id: string };
  localStorage.setItem(clientStorageKey(redirectUri), clientId);
  return clientId;
}

async function storeTokens(clientId: string, tokens: TokenResponse): Promise<string> {
  accessToken = { value: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 };
  await invoke("secure_store_set", { key: serverKey(), value: JSON.stringify({ clientId, refreshToken: tokens.refresh_token }) });
  return tokens.access_token;
}

async function storedRefresh(): Promise<{ clientId: string; refreshToken: string } | null> {
  const value = await invoke<string | null>("secure_store_get", { key: serverKey() });
  return value ? JSON.parse(value) as { clientId: string; refreshToken: string } : null;
}

async function waitForRedirect(port: number, state: string): Promise<URL> {
  let stopListening: (() => void) | undefined;
  let timer: number | undefined;
  try {
    return await new Promise<URL>((resolve, reject) => {
      timer = window.setTimeout(() => reject(new Error("Sign-in timed out. Try again.")), SIGN_IN_TIMEOUT_MS);
      void listen<string>("oauth-redirect", (event) => {
        const url = new URL(event.payload, `http://127.0.0.1:${port}`);
        if (url.searchParams.get("state") === state) resolve(url);
      }).then((unlisten) => { stopListening = unlisten; });
    });
  } finally {
    window.clearTimeout(timer);
    stopListening?.();
  }
}

export async function signInWithBrowser(): Promise<void> {
  const port = await invoke<number>("start_loopback_redirect");
  const redirectUri = `http://127.0.0.1:${port}${CALLBACK_PATH}`;
  const clientId = await registeredClient(`http://127.0.0.1${CALLBACK_PATH}`);
  const verifier = randomValue();
  const state = randomValue();
  const authorize = new URL(resolveServerUrl("/oauth/authorize"));
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code_challenge: await challengeFor(verifier),
    code_challenge_method: "S256",
    scope: SCOPE,
    resource: resource(),
    state,
  }).toString();
  const redirect = waitForRedirect(port, state);
  await openUrl(authorize.toString());
  const callback = await redirect;
  const code = callback.searchParams.get("code");
  if (!code) throw new Error("Sign-in was cancelled.");
  const response = await postForm("/oauth/token", {
    grant_type: "authorization_code",
    client_id: clientId,
    redirect_uri: redirectUri,
    code,
    code_verifier: verifier,
    resource: resource(),
  });
  if (!response.ok) throw new Error("Sign-in failed. Try again.");
  await storeTokens(clientId, await response.json() as TokenResponse);
}

async function refreshAccessToken(): Promise<string | null> {
  const stored = await storedRefresh();
  if (!stored) return null;
  const response = await postForm("/oauth/token", {
    grant_type: "refresh_token",
    client_id: stored.clientId,
    refresh_token: stored.refreshToken,
    resource: resource(),
  });
  if (response.status === 400 || response.status === 401) {
    await forgetTokens();
    return null;
  }
  if (!response.ok) throw new Error("Server could not be reached.");
  return storeTokens(stored.clientId, await response.json() as TokenResponse);
}

export async function nativeAccessToken(): Promise<string | null> {
  if (accessToken && accessToken.expiresAt - EXPIRY_MARGIN_MS > Date.now()) return accessToken.value;
  refreshing ??= refreshAccessToken().finally(() => { refreshing = null; });
  return refreshing;
}

async function forgetTokens(): Promise<void> {
  accessToken = null;
  await invoke("secure_store_delete", { key: serverKey() });
}

export async function signOutNative(): Promise<void> {
  const stored = await storedRefresh();
  if (stored) await postForm("/oauth/revoke", { token: stored.refreshToken, client_id: stored.clientId });
  await forgetTokens();
}

export async function realtimeProtocols(): Promise<string[]> {
  const token = isNativeClient() ? await nativeAccessToken() : null;
  return token ? ["northstar", `bearer.${token}`] : ["northstar"];
}
