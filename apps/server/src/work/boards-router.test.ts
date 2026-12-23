import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ServerEvent, WhiteboardCard, WorldObject } from "@workhard/shared";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";
import { multipart } from "../testing/multipart.js";
import { MemoryDatabase } from "../persistence/memory-database.js";

const applications: Awaited<ReturnType<typeof createTestApplication>>[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

const png = () => sharp({ create: { width: 800, height: 400, channels: 3, background: "#a18bd1" } }).png().toBuffer();
const imageCard = (src: string): WhiteboardCard => ({ id: "image", kind: "image", src, title: "", text: "", color: "blue", status: "todo", dueDate: "", x: 0, y: 0, width: 240, height: 220 });

async function fixture() {
  const database = new MemoryDatabase();
  const context = await createTestApplication({ database, fixture: true });
  applications.push(context);
  const cookie = await context.signIn("maya");
  const layout = context.store.getLayout("floor-studio")!;
  const objects: WorldObject[] = [
    { id: "notes", assetId: "equipment-whiteboard", floorId: layout.floorId, x: 192, y: 192, rotation: 0, variantId: "graphite" },
    { id: "tasks", assetId: "equipment-checklist", floorId: layout.floorId, x: 336, y: 192, rotation: 0, variantId: "white" },
  ];
  context.store.replaceLayout({ ...layout, revision: layout.revision + 1, rooms: [], walls: [], openings: [], objects });
  const events: ServerEvent[] = [];
  context.runtime.connect("user-maya", layout.floorId, (event) => events.push(event));
  context.runtime.restorePlayers(context.runtime.serializePlayers().map((player) => ({ ...player, floorId: layout.floorId, x: 324, y: 232 })));
  const request = (method: "POST" | "PATCH" | "DELETE", path: string, payload?: object) =>
    context.app.inject({ method, url: `/api/v1${path}`, headers: authHeaders(cookie), ...(payload ? { payload } : {}) });
  const upload = async (file: File, headers = authHeaders(cookie), board = "notes") => {
    const body = await multipart("image", file);
    return context.app.inject({ method: "POST", url: `/api/v1/whiteboards/${board}/images`, headers: { ...headers, "content-type": body.contentType }, payload: body.payload });
  };
  const moveAway = () => context.runtime.restorePlayers(context.runtime.serializePlayers().map((player) => ({ ...player, x: 800, y: 800 })));
  const workState = (id: string) => context.store.getObject(id)?.workState;
  return { ...context, database, cookie, events, request, upload, moveAway, workState };
}

describe("whiteboards", () => {
  it("shows a save to the office at once and answers only when it is stored", async () => {
    const { database, events, request } = await fixture();
    const store = database.saveWorkspaceState.bind(database);
    let finish!: () => void;
    vi.spyOn(database, "saveWorkspaceState").mockImplementationOnce(async (state) => {
      await new Promise<void>((resolve) => { finish = resolve; });
      await store(state);
    });
    const answered = vi.fn();
    const saving = request("PATCH", "/whiteboards/notes", { baseRevision: 0, document: { text: "Plan", cards: [] } }).then((response) => { answered(); return response; });
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    expect(events.some((event) => event.type === "layout.updated")).toBe(true);
    expect(answered).not.toHaveBeenCalled();
    finish();
    const saved = await saving;
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({ revision: 1 });
    expect((await database.loadWorkspaceState())!.store.layouts.flatMap((layout) => layout.objects).find((object) => object.id === "notes")!.workState)
      .toEqual({ kind: "whiteboard", revision: 1, document: { text: "Plan", cards: [] } });
  });

  it("rejects stale saves and sends the latest board again", async () => {
    const { events, request, workState } = await fixture();
    await request("PATCH", "/whiteboards/notes", { baseRevision: 0, document: { text: "First", cards: [] } });
    events.length = 0;
    const stale = await request("PATCH", "/whiteboards/notes", { baseRevision: 0, document: { text: "Stale", cards: [] } });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "conflict", reason: "work_object_conflict", detail: "The board changed. Review the latest version and try again." });
    expect(events).toContainEqual(expect.objectContaining({ type: "layout.updated" }));
    expect(workState("notes")).toMatchObject({ revision: 1, document: { text: "First" } });
  });

  it("does not confirm a save the database refused", async () => {
    const { database, request } = await fixture();
    vi.spyOn(database, "saveWorkspaceState").mockRejectedValueOnce(new Error("Database unavailable"));
    expect((await request("PATCH", "/whiteboards/notes", { baseRevision: 0, document: { text: "Plan", cards: [] } })).statusCode).toBe(500);
  });

  it("keeps uploaded images and rejects a board that shows an expired one", async () => {
    const { upload, request, workState } = await fixture();
    const missing = await request("PATCH", "/whiteboards/notes", { baseRevision: 0, document: { text: "", cards: [imageCard(`/v1/whiteboards/images/${"a".repeat(64)}`)] } });
    expect(missing.statusCode).toBe(409);
    expect(missing.json().reason).toBe("image_expired");
    expect(workState("notes")).toBeUndefined();
    const { url } = (await upload(new File([await png()], "plan.png", { type: "image/png" }))).json();
    expect((await request("PATCH", "/whiteboards/notes", { baseRevision: 0, document: { text: "", cards: [imageCard(url)] } })).statusCode).toBe(200);
    expect(workState("notes")).toMatchObject({ document: { cards: [{ src: url }] } });
  });

  it("stores images, keeps their proportions, stores the same image once and shows them only after sign-in", async () => {
    const { app, cookie, upload } = await fixture();
    const file = new File([await png()], "plan.png", { type: "image/png" });
    const uploaded = await upload(file);
    expect(uploaded.statusCode).toBe(201);
    const { url } = uploaded.json();
    expect(url).toMatch(/^\/v1\/whiteboards\/images\/[a-f0-9]{64}$/);
    expect(uploaded.headers.location).toBe(url);
    expect((await upload(file)).json()).toEqual({ url });
    expect((await app.inject(url)).statusCode).toBe(401);
    const fetched = await app.inject({ url, headers: { cookie } });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.headers["content-type"]).toBe("image/webp");
    expect(await sharp(fetched.rawPayload).metadata()).toMatchObject({ width: 800, height: 400 });
    expect((await app.inject({ url: "/v1/whiteboards/images/invalid", headers: { cookie } })).statusCode).toBe(404);
  });

  it("rejects unauthenticated, mislabelled, corrupt and distant uploads", async () => {
    const { upload, moveAway } = await fixture();
    const source = await png();
    const file = new File([source], "plan.png", { type: "image/png" });
    expect((await upload(file, authHeaders())).statusCode).toBe(401);
    expect((await upload(new File([source], "plan.jpg", { type: "image/jpeg" }))).statusCode).toBe(422);
    expect((await upload(new File([source.subarray(0, 16)], "plan.png", { type: "image/png" }))).json()).toMatchObject({ code: "invalid_input", detail: "This image could not be read. Choose another image." });
    expect((await upload(file, undefined, "tasks")).json()).toMatchObject({ code: "invalid_input", reason: "work_object_invalid" });
    moveAway();
    expect((await upload(file)).json()).toMatchObject({ code: "forbidden", reason: "work_object_too_far" });
  });
});

describe("checklists", () => {
  it("adds, renames, completes and removes items", async () => {
    const { request, workState } = await fixture();
    const added = await request("POST", "/checklists/tasks/items", { text: "  Review demo  " });
    expect(added.statusCode).toBe(201);
    const item = added.json();
    expect(item).toEqual({ id: expect.any(String), text: "Review demo", completed: false });
    expect(added.headers.location).toBe(`/api/v1/checklists/tasks/items/${item.id}`);
    expect((await request("PATCH", `/checklists/tasks/items/${item.id}`, { text: "Review release demo" })).json()).toEqual({ ...item, text: "Review release demo" });
    expect((await request("PATCH", `/checklists/tasks/items/${item.id}`, { completed: true })).json()).toEqual({ ...item, text: "Review release demo", completed: true });
    expect((await request("DELETE", `/checklists/tasks/items/${item.id}`)).statusCode).toBe(204);
    expect(workState("tasks")).toEqual({ kind: "checklist", revision: 4, items: [] });
    expect((await request("DELETE", `/checklists/tasks/items/${item.id}`)).json()).toMatchObject({ code: "not_found", reason: "checklist_item_not_found" });
  });

  it("rejects blank text, the wrong kind of board, removed boards and people who stand elsewhere", async () => {
    const { request, moveAway, workState } = await fixture();
    expect((await request("POST", "/checklists/tasks/items", { text: " " })).statusCode).toBe(422);
    expect((await request("POST", "/checklists/notes/items", { text: "Wrong board" })).json().reason).toBe("work_object_invalid");
    expect((await request("POST", "/checklists/gone/items", { text: "Removed" })).json()).toMatchObject({ code: "not_found", reason: "work_object_not_found" });
    moveAway();
    expect((await request("POST", "/checklists/tasks/items", { text: "Too far" })).json()).toMatchObject({ code: "forbidden", reason: "work_object_too_far" });
    expect(workState("tasks")).toBeUndefined();
  });
});
