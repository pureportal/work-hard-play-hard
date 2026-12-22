import { randomUUID } from "node:crypto";
import { createPgAuditStore } from "@pureportal/server/pg";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { testIdentitySettings } from "../testing/identity.js";
import { workerDatabase } from "../testing/postgres-server.js";

const PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1_000;
const DAY_MS = 24 * 60 * 60_000;

afterEach(() => {
  vi.restoreAllMocks();
});

it("deletes tool calls older than 30 days when pruning", async () => {
  const intervals = vi.spyOn(globalThis, "setInterval");
  const context = await createTestApplication({ database: new MemoryDatabase() });
  const { pool } = testIdentitySettings(workerDatabase(process.env.VITEST_POOL_ID));
  try {
    const audit = createPgAuditStore(pool);
    const grantId = randomUUID();
    for (const [tool, age] of [["expired", 31 * DAY_MS], ["kept", 29 * DAY_MS]] as const) {
      await audit.record({
        at: new Date(Date.now() - age),
        userId: randomUUID(),
        tenantId: null,
        grantId,
        clientId: null,
        tool,
        operation: null,
        write: false,
        outcome: "success",
        code: null,
        entityIds: [],
        requestId: randomUUID(),
        script: null,
        alerts: [],
      });
    }
    await context.app.ready();
    const prune = intervals.mock.calls.find(([, delay]) => delay === PRUNE_INTERVAL_MS)?.[0];
    if (typeof prune !== "function") throw new Error("No prune schedule was registered");

    prune();

    await expect.poll(async () => (await audit.listForGrant(grantId, 10)).map((call) => call.tool)).toEqual(["kept"]);
  } finally {
    await pool.end();
    await context.app.close();
  }
});
