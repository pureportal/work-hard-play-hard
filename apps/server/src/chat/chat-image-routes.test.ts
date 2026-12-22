import sharp from "sharp";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";
import { multipart } from "../testing/multipart.js";

type Application = Awaited<ReturnType<typeof createTestApplication>>;
const applications = new Set<Application>();
let webp: Buffer;

beforeAll(async () => {
  webp = await sharp({ create: { width: 2, height: 2, channels: 4, background: "#123456" } }).webp().toBuffer();
});

afterEach(async () => {
  await Promise.all([...applications].map(({ app }) => app.close()));
  applications.clear();
  vi.restoreAllMocks();
});

async function application(database = new MemoryDatabase()): Promise<Application> {
  const context = await createTestApplication({ database, fixture: true });
  applications.add(context);
  return context;
}

async function login(context: Application, username = "maya"): Promise<string> {
  const authenticated = await context.signIn(username);
  expect(authenticated).toBeDefined();
  return authenticated;
}

async function upload(context: Application, cookie: string, file = new File([webp], "diagram.webp", { type: "image/webp" }), conversationId = "conversation-leo") {
  const body = await multipart("image", file);
  return context.app.inject({
    method: "POST",
    url: `/api/v1/conversations/${conversationId}/images`,
    headers: { ...authHeaders(cookie || undefined), "content-type": body.contentType },
    payload: body.payload,
  });
}

function imageUrl(response: { json: () => { images: { id: string }[] } }): string {
  return `/v1/chat/images/${response.json().images[0]!.id}`;
}

describe("database-backed chat image API", () => {
  it("posts the image as a message and keeps direct-chat images private", async () => {
    const context = await application();
    const maya = await login(context);
    const jonas = await login(context, "jonas");
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]);
    const publish = vi.spyOn(context.runtime, "publishChatMessage");

    const uploaded = await upload(context, maya, new File([png], "diagram.png", { type: "image/png" }));

    expect(uploaded.statusCode).toBe(201);
    expect(uploaded.headers.location).toBe(`/api/v1/messages/${uploaded.json().id}`);
    expect(uploaded.json()).toMatchObject({
      body: "",
      conversationId: "conversation-leo",
      author: { id: "user-maya" },
      images: [{ name: "diagram.png", mimeType: "image/png", size: png.length }],
    });
    expect(publish).toHaveBeenCalledWith(expect.objectContaining({ attachments: [expect.objectContaining({ url: imageUrl(uploaded) })] }));
    const participantImage = await context.app.inject({ method: "GET", url: imageUrl(uploaded), headers: { cookie: maya } });
    expect(participantImage.statusCode).toBe(200);
    expect(participantImage.headers["content-type"]).toBe("image/png");
    expect(participantImage.rawPayload).toEqual(png);
    expect((await context.app.inject({ method: "GET", url: imageUrl(uploaded), headers: { cookie: jonas } })).statusCode).toBe(404);
  });

  it("rejects files that are not images or claim another image type", async () => {
    const context = await application();
    const cookie = await login(context);

    for (const file of [
      new File([Buffer.from("not-an-image")], "notes.png", { type: "image/png" }),
      new File([webp], "diagram.png", { type: "image/png" }),
      new File([Buffer.from("plain")], "notes.txt", { type: "text/plain" }),
    ]) {
      const response = await upload(context, cookie, file, "conversation-team");
      expect(response.statusCode, file.name).toBe(422);
      expect(response.json()).toMatchObject({ code: "invalid_input" });
    }
    const oversized = await upload(context, cookie, new File([Buffer.alloc(5 * 1024 * 1024 + 1)], "large.webp", { type: "image/webp" }), "conversation-team");
    expect(oversized.statusCode).toBe(422);
  });

  it("round-trips WebP uploads through the database across application restarts", async () => {
    const database = new MemoryDatabase();
    const context = await application(database);
    const cookie = await login(context);
    const uploaded = await upload(context, cookie);
    expect(uploaded.statusCode).toBe(201);
    const attachment = { ...uploaded.json().images[0], url: imageUrl(uploaded) };
    expect(attachment).toMatchObject({ name: "diagram.webp", mimeType: "image/webp", size: webp.length });
    expect(await database.readChatImage(attachment.id)).toEqual(webp);

    const read = vi.spyOn(database, "readChatImage");
    const cached = await context.app.inject({ method: "GET", url: attachment.url, headers: { cookie } });
    expect(cached.statusCode).toBe(200);
    expect(cached.rawPayload).toEqual(webp);
    expect(cached.headers).toMatchObject({
      "content-type": "image/webp",
      "content-disposition": "inline; filename*=UTF-8''diagram.webp",
      "x-content-type-options": "nosniff",
      "cache-control": "private, max-age=86400",
    });
    expect(read).not.toHaveBeenCalled();

    await context.app.close();
    applications.delete(context);
    const restarted = await application(database);
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const response = await restarted.app.inject({ method: "GET", url: attachment.url, headers: { cookie } });
      expect(response.statusCode).toBe(200);
      expect(response.rawPayload).toEqual(webp);
    }
    expect(read).toHaveBeenCalledExactlyOnceWith(attachment.id);
  });

  it("checks authentication and conversation access before reading cached images", async () => {
    const database = new MemoryDatabase();
    const context = await application(database);
    const cookie = await login(context);
    const outsiderCookie = await login(context, "jonas");
    const uploaded = await upload(context, cookie);
    expect(uploaded.statusCode).toBe(201);
    const url = imageUrl(uploaded);
    const read = vi.spyOn(database, "readChatImage");
    const save = vi.spyOn(database, "saveChatImage");

    expect((await context.app.inject({ method: "GET", url })).statusCode).toBe(401);
    expect((await context.app.inject({ method: "GET", url, headers: { cookie: outsiderCookie } })).statusCode).toBe(404);
    expect((await upload(context, "")).statusCode).toBe(401);
    expect((await upload(context, outsiderCookie)).statusCode).toBe(404);
    expect(read).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();
  });

  it("does not create or publish a message when saving its image fails", async () => {
    const database = new MemoryDatabase();
    const context = await application(database);
    const cookie = await login(context);
    const messages = context.store.exportMutableState().messages;
    vi.spyOn(database, "saveChatImage").mockRejectedValueOnce(new Error("Database unavailable"));
    const publish = vi.spyOn(context.runtime, "publishChatMessage");

    const response = await upload(context, cookie);
    expect(response.statusCode).toBe(500);
    expect(response.json()).toMatchObject({ code: "internal" });
    expect(context.store.exportMutableState().messages).toEqual(messages);
    expect(publish).not.toHaveBeenCalled();
  });

  it("removes the stored image if adding its message fails", async () => {
    const database = new MemoryDatabase();
    const context = await application(database);
    const cookie = await login(context);
    const save = vi.spyOn(database, "saveChatImage");
    const remove = vi.spyOn(database, "removeChatImage");
    vi.spyOn(context.store, "addMessage").mockImplementationOnce(() => { throw new Error("CONVERSATION_FORBIDDEN"); });

    expect((await upload(context, cookie)).statusCode).toBe(500);
    const imageId = save.mock.calls[0]![0];
    expect(remove).toHaveBeenCalledExactlyOnceWith(imageId);
    expect(await database.readChatImage(imageId)).toBeUndefined();
  });

  it("distinguishes missing image data from database failures and retries failed reads", async () => {
    const database = new MemoryDatabase();
    const context = await application(database);
    const cookie = await login(context);
    const uploaded = await upload(context, cookie);
    expect(uploaded.statusCode).toBe(201);
    const attachment = { ...uploaded.json().images[0], url: imageUrl(uploaded) };
    await context.app.close();
    applications.delete(context);
    const restarted = await application(database);
    await database.removeChatImage(attachment.id);

    const missing = await restarted.app.inject({ method: "GET", url: attachment.url, headers: { cookie } });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toMatchObject({ code: "IMAGE_NOT_FOUND" });

    vi.spyOn(database, "readChatImage").mockRejectedValueOnce(new Error("Database unavailable"));
    const unavailable = await restarted.app.inject({ method: "GET", url: attachment.url, headers: { cookie } });
    expect(unavailable.statusCode).toBe(500);
    expect(unavailable.json()).toMatchObject({ code: "REQUEST_FAILED" });

    await database.saveChatImage(attachment.id, webp);
    const recovered = await restarted.app.inject({ method: "GET", url: attachment.url, headers: { cookie } });
    expect(recovered.statusCode).toBe(200);
    expect(recovered.rawPayload).toEqual(webp);
  });
});
