import { createHash } from "node:crypto";
import type { WhiteboardDocument } from "@workhard/shared";
import type { FastifyInstance, FastifyRequest } from "fastify";
import sharp from "sharp";
import type { ApplicationDatabase } from "../persistence/application-database.js";

const IMAGE_PATH = "/v1/whiteboards/images/";

export class WhiteboardImageInputError extends Error {}

export async function storeWhiteboardImage(database: ApplicationDatabase, objectId: string, source: Buffer): Promise<string> {
  const { data, info } = await sharp(source, { animated: false, failOn: "warning", limitInputPixels: 25_000_000 })
    .rotate().resize(1600, 1200, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 88 }).toBuffer({ resolveWithObject: true })
    .catch(() => { throw new WhiteboardImageInputError("This image could not be read. Choose another image."); });
  const id = createHash("sha256").update(data).digest("hex");
  await database.saveWhiteboardImage({ id, image: data, width: info.width, height: info.height, objectId });
  return `${IMAGE_PATH}${id}`;
}

export function storedImageIds(document: WhiteboardDocument): Set<string> {
  return new Set(document.cards.flatMap((card) => card.kind === "image" && card.src.startsWith(IMAGE_PATH) ? [card.src.slice(IMAGE_PATH.length)] : []));
}

export function registerWhiteboardImageRoute(app: FastifyInstance, { database, authenticate }: {
  database: ApplicationDatabase;
  authenticate: (request: FastifyRequest) => Promise<string | undefined>;
}): void {
  app.get<{ Params: { imageId: string } }>(`${IMAGE_PATH}:imageId`, async (request, reply) => {
    if (!await authenticate(request)) return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to view this image." });
    const { imageId } = request.params;
    if (!/^[a-f0-9]{64}$/.test(imageId)) return reply.code(404).send({ code: "IMAGE_NOT_FOUND", message: "Image not found." });
    const data = await database.readWhiteboardImage(imageId);
    if (!data) return reply.code(404).send({ code: "IMAGE_NOT_FOUND", message: "Image not found." });
    return reply.header("content-type", "image/webp").header("x-content-type-options", "nosniff")
      .header("cache-control", "private, max-age=3600").send(data);
  });
}
