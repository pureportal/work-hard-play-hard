import type { FastifyInstance } from "fastify";
import sharp from "sharp";

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#6757e8"/><g transform="translate(64 64) scale(0.75)" fill="#ffffff"><path d="M104 40H212A28 28 0 0 1 240 68V90A150 150 0 0 1 90 240H68A28 28 0 0 1 40 212V104A64 64 0 0 1 104 40ZM408 40H300A28 28 0 0 0 272 68V90A150 150 0 0 0 422 240H444A28 28 0 0 0 472 212V104A64 64 0 0 0 408 40ZM104 472H212A28 28 0 0 0 240 444V422A150 150 0 0 0 90 272H68A28 28 0 0 0 40 300V408A64 64 0 0 0 104 472ZM408 472H300A28 28 0 0 1 272 444V422A150 150 0 0 1 422 272H444A28 28 0 0 1 472 300V408A64 64 0 0 1 408 472ZM256 154Q267 245 358 256Q267 267 256 358Q245 267 154 256Q245 245 256 154Z"/></g></svg>`;
const CACHE_CONTROL = "public, max-age=86400";

export function registerIconRoutes(app: FastifyInstance): void {
  let png: Promise<Buffer> | undefined;
  app.get("/icon.svg", async (_request, reply) => reply.type("image/svg+xml").header("cache-control", CACHE_CONTROL).send(ICON_SVG));
  app.get("/icon-512.png", async (_request, reply) => {
    png ??= sharp(Buffer.from(ICON_SVG)).png().toBuffer();
    return reply.type("image/png").header("cache-control", CACHE_CONTROL).send(await png);
  });
}
