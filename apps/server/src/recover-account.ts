import { DEFAULT_CORPORATE_IDENTITY } from "@workhard/shared";
import pg from "pg";
import { authTheme, createIdentity, readAuthSecret } from "./identity/identity.js";
import { Membership } from "./identity/membership.js";
import { issueRecoveryLink } from "./identity/recovery-link.js";
import { readPostgreSqlConnection } from "./persistence/database-config.js";

const email = process.argv[2];
if (!email) {
  console.error("Usage: recover-account <email>");
  process.exit(2);
}

const publicOrigin = new URL(process.env.CLIENT_URL ?? "http://127.0.0.1:5173").origin;
const pool = new pg.Pool(readPostgreSqlConnection());
try {
  const { auth } = createIdentity({
    pool,
    publicOrigin,
    ...readAuthSecret(),
    appName: DEFAULT_CORPORATE_IDENTITY.applicationName,
    theme: authTheme(DEFAULT_CORPORATE_IDENTITY, publicOrigin),
    breachCheck: null,
    membership: new Membership(pool),
  });
  const link = await issueRecoveryLink(auth, publicOrigin, email);
  if (link) {
    console.log(link);
  } else {
    console.error(`No active account uses ${email}.`);
    process.exitCode = 1;
  }
} finally {
  await pool.end();
}
