import { fileURLToPath } from "node:url";
import { defineConfig } from "@playwright/test";
import type { ParityOptions } from "@pureportal/parity/playwright";

const CLIENT_PORT = 4482;
const SERVER_PORT = 4481;
const CLIENT_URL = `http://127.0.0.1:${CLIENT_PORT}`;
const SERVER_URL = `http://127.0.0.1:${SERVER_PORT}`;

export default defineConfig<ParityOptions>({
  testDir: "e2e",
  testMatch: [
    "parity.spec.ts",
    "boards.spec.ts",
    "connected-apps.spec.ts",
    "office-connected-apps.spec.ts",
    "settings.spec.ts",
  ],
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL: CLIENT_URL,
    channel: "msedge",
    viewport: { width: 1440, height: 900 },
    parityDocument: fileURLToPath(new URL("../../openapi/northstar.openapi.json", import.meta.url)),
    parityOutput: fileURLToPath(new URL("parity-results", import.meta.url)),
  },
  webServer: [
    {
      command: `pnpm --filter @workhard/server exec tsx src/testing/parity-server.ts ${SERVER_PORT} ${CLIENT_URL}`,
      url: `${SERVER_URL}/v1/health/ready`,
      timeout: 600_000,
    },
    {
      command: `vite preview --port ${CLIENT_PORT}`,
      url: CLIENT_URL,
      env: { NORTHSTAR_API_URL: SERVER_URL },
      timeout: 120_000,
    },
  ],
});
