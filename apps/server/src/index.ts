import pg from "pg";
import { createApplication } from "./app.js";
import { readAuthSecret, readBreachCheck } from "./identity/identity.js";
import { createSmtpMailer } from "./identity/smtp-mailer.js";
import { readPostgreSqlConnection } from "./persistence/database-config.js";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";
const { secret, previousSecret } = readAuthSecret();
const pool = new pg.Pool(readPostgreSqlConnection());
const { app } = await createApplication({
  logger: true,
  ...(process.env.TRUST_PROXY ? { trustProxy: process.env.TRUST_PROXY } : {}),
  identity: {
    pool,
    secret,
    previousSecret,
    mailer: createSmtpMailer(),
    breachCheck: readBreachCheck(),
    recoverAccountEmail: process.env.RECOVER_ACCOUNT_EMAIL?.trim() || undefined,
  },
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
