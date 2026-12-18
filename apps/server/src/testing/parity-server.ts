import { createSeededDatabase, startSeededServer, stopServer } from "./seeded-server.js";

const DATABASE = "northstar_parity";
const [port, clientUrl] = process.argv.slice(2);
if (!port || !clientUrl) throw new Error("Usage: parity-server <port> <client URL>");

await createSeededDatabase(DATABASE);
const server = await startSeededServer({ port: Number(port), database: DATABASE, clientUrl });

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void stopServer(server).finally(() => process.exit(0));
  });
}
