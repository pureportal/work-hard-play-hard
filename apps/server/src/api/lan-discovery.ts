import { advertiseLanServer } from "@pureportal/discovery";
import type { FastifyInstance } from "fastify";
import { SLUG } from "./contract/shared.js";

const DEFAULT_PORTS = { http: 80, https: 443 } as const;

export function readLanDiscovery(environment: NodeJS.ProcessEnv = process.env): boolean {
  const setting = environment.NORTHSTAR_LAN_DISCOVERY?.trim().toLowerCase() ?? "off";
  if (setting !== "on" && setting !== "off") throw new Error("NORTHSTAR_LAN_DISCOVERY must be on or off.");
  return setting === "on";
}

export function advertiseOnLan(app: FastifyInstance, { publicOrigin, name }: { publicOrigin: string; name: string }): void {
  const origin = new URL(publicOrigin);
  const scheme = origin.protocol === "https:" ? "https" : "http";
  let advertisement: { stop(): Promise<void> } | undefined;
  app.addHook("onListen", async () => {
    advertisement = advertiseLanServer({
      name,
      app: SLUG,
      host: origin.hostname,
      port: Number(origin.port) || DEFAULT_PORTS[scheme],
      path: "/mcp",
      scheme,
    });
    app.log.info({ origin: origin.origin }, "Advertising the MCP server on the local network");
  });
  app.addHook("onClose", async () => {
    await advertisement?.stop();
  });
}
