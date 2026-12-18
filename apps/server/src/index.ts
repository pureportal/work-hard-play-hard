import pg from "pg";
import { createApplication } from "./app.js";
import { readLanDiscovery } from "./api/lan-discovery.js";
import { readAuthSecret, readBreachCheck, readPurePortalIssuer } from "./identity/identity.js";
import { readPostgreSqlConnection } from "./persistence/database-config.js";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";
const { secret, previousSecret } = readAuthSecret();
const pool = new pg.Pool(readPostgreSqlConnection());
const { app } = await createApplication({
  logger: true,
  lanDiscovery: readLanDiscovery(),
  ...(process.env.TRUST_PROXY ? { trustProxy: process.env.TRUST_PROXY } : {}),
  identity: { pool, secret, previousSecret, breachCheck: readBreachCheck(), pureportalIssuer: readPurePortalIssuer() },
});

const close = async (): Promise<void> => {
  await app.close();
  process.exit(0);
};

process.once("SIGINT", () => {
  void close();
});
process.once("SIGTERM", () => {
  void close();
});

try {
  await app.listen({ port, host });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
