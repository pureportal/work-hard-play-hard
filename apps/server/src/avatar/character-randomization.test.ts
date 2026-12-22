import { characterAppearanceKey, DEFAULT_CHARACTER_APPEARANCE, randomCharacterAppearance } from "@workhard/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryDatabase } from "../persistence/memory-database.js";
import { createInitialData } from "../initial-data.js";
import { createTestData } from "../testing/workspace-data.js";
import { createFirstOwner, createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";
import { WorkspaceStore } from "../store.js";
import { WorldRuntime } from "../world/world-runtime.js";
import { characterAppearanceSchema } from "./character-schema.js";

afterEach(() => vi.restoreAllMocks());

describe("initial character appearance", () => {
  it("randomizes every customization slot and returns independent appearances", () => {
    const random = vi.spyOn(Math, "random").mockReturnValue(0);
    const first = randomCharacterAppearance();
    random.mockReturnValue(0.999999);
    const second = randomCharacterAppearance();
    expect(first).toEqual({ face: "calm", hairstyle: "bob", upperBody: "street", lowerBody: "street", shoes: "street", headwear: "none" });
    expect(second).toEqual({ face: "playful", hairstyle: "wetlook", upperBody: "harness", lowerBody: "harness", shoes: "harness", headwear: "masquerade" });
    expect(first).not.toBe(second);
  });

  it("creates characters for every new member", () => {
    const store = new WorkspaceStore(createInitialData());
    const owner = store.addMember({ id: "owner", name: "owner", email: "owner@example.com" }, "owner");
    const member = store.addMember({ id: "member", name: "member", email: "member@example.com" }, "member");
    const guest = store.addMember({ id: "guest", name: "guest", email: "guest@example.com" }, "guest");
    for (const created of [owner, member, guest]) expect(characterAppearanceSchema.safeParse(created.character).success).toBe(true);
    const restored = new WorkspaceStore(createInitialData());
    restored.restoreMutableState(store.exportMutableState());
    expect(restored.getMembers()).toEqual(store.getMembers());
  });

  it("assigns varied characters to seeded testing players and includes them in the world", () => {
    let seed = 17;
    vi.spyOn(Math, "random").mockImplementation(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
    const store = new WorkspaceStore(createTestData());
    const runtime = new WorldRuntime(store);
    try {
      const members = store.getMembers();
      expect(new Set(members.map((member) => characterAppearanceKey(member.character))).size).toBe(members.length);
      for (const player of runtime.serializePlayers()) {
        expect(characterAppearanceSchema.safeParse(store.getMember(player.userId)?.character).success).toBe(true);
      }
      expect(runtime.serializePlayers().length).toBeGreaterThan(1);
    } finally {
      runtime.stop();
    }
  });

  it("persists a new member's appearance on first use and keeps later customization after restart", async () => {
    const database = new MemoryDatabase();
    const first = await createTestApplication({ database });
    const cookie = await createFirstOwner(first, "new@example.com");
    try {
      const session = await first.app.inject({ url: "/v1/session", headers: { cookie } });
      expect(session.json().member).toBe(true);
      const userId = session.json().user.id as string;
      const character = first.store.getMember(userId)!.character;
      expect(characterAppearanceSchema.safeParse(character).success).toBe(true);
      expect((await database.loadWorkspaceState())?.store.members.find((member) => member.id === userId)?.character).toEqual(character);
      for (let reload = 0; reload < 3; reload++) {
        const bootstrap = await first.app.inject({ method: "GET", url: "/v1/bootstrap", headers: { cookie } });
        expect(bootstrap.json().members.find((member: { id: string }) => member.id === userId).character).toEqual(character);
      }
      const customized = { ...DEFAULT_CHARACTER_APPEARANCE, hairstyle: "swept", headwear: "cap" };
      expect((await first.app.inject({ method: "PUT", url: "/api/v1/characters/current", headers: authHeaders(cookie), payload: customized })).statusCode).toBe(200);
      await first.app.close();
      const restored = await createTestApplication({ database });
      try {
        expect(restored.store.getMember(userId)?.character).toEqual(customized);
      } finally {
        await restored.app.close();
      }
    } finally {
      await first.app.close();
    }
  });
});
