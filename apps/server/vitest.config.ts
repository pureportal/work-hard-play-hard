import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    globalSetup: ["./src/testing/postgres-server.ts"],
    hookTimeout: 120_000,
    maxWorkers: 4,
    testTimeout: 30_000,
  },
});
