import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApplication } from "../testing/application.js";
import { authHeaders } from "../testing/identity.js";
import { multipart } from "../testing/multipart.js";
import { MemoryDatabase } from "../persistence/memory-database.js";

type Application = Awaited<ReturnType<typeof createTestApplication>>;
const applications: Application[] = [];

afterEach(async () => {
  await Promise.all(applications.splice(0).map(({ app }) => app.close()));
});

describe("corporate identity API", () => {
  it("persists administrator-managed identity and exposes it before authentication", async () => {
    const database = new MemoryDatabase();
    const context = await createTestApplication({ database, fixture: true });
    applications.push(context);
    const ownerCookie = await loginCookie(context);
    const adminCookie = await loginCookie(context, "leo");
    const settings = {
      applicationName: "Acme Spaces",
      primaryColor: "#123ABC",
      secondaryColor: "#F28C28",
      authenticationLayout: "centered",
    };

    const memberCookie = await loginCookie(context, "jonas");

    const anonymous = await update(context, undefined, settings);
    const byMember = await update(context, memberCookie, settings);
    const invalid = await update(context, ownerCookie, { ...settings, primaryColor: "blue" });
    const byAdmin = await update(context, adminCookie, settings);
    const updated = await update(context, ownerCookie, settings);
    const read = await context.app.inject({ method: "GET", url: "/api/v1/branding-settings", headers: authHeaders(memberCookie) });
    const session = await context.app.inject({ method: "GET", url: "/v1/session" });
    const adminBootstrap = await context.app.inject({
      method: "GET",
      url: "/v1/bootstrap",
      headers: { cookie: adminCookie },
    });

    expect(anonymous.statusCode).toBe(401);
    expect(byMember.statusCode).toBe(403);
    expect(invalid.statusCode).toBe(422);
    expect(invalid.json()).toMatchObject({ code: "invalid_input" });
    expect(byAdmin.statusCode).toBe(200);
    expect(updated.statusCode).toBe(200);
    expect(updated.json()).toEqual({
      ...settings,
      primaryColor: "#123abc",
      secondaryColor: "#f28c28",
    });
    expect(read.json()).toEqual(updated.json());
    expect(session.json().corporateIdentity).toEqual(updated.json());
    expect(adminBootstrap.json().corporateIdentity).toEqual(updated.json());

    await context.app.close();
    applications.splice(applications.indexOf(context), 1);
    const restored = await createTestApplication({ database, fixture: true });
    applications.push(restored);
    expect((await restored.app.inject({ method: "GET", url: "/v1/session" })).json().corporateIdentity)
      .toEqual(updated.json());
  }, 30_000);

  it("stores an optimized logo as a database BLOB and restores its public URL", async () => {
    const database = new MemoryDatabase();
    const context = await createTestApplication({ database, fixture: true });
    applications.push(context);
    const cookie = await loginCookie(context);
    const input = await sharp({
      create: {
        width: 1600,
        height: 600,
        channels: 4,
        background: "#2457d6",
      },
    }).png().toBuffer();

    const mismatched = await uploadLogo(context, cookie, new File([input], "logo.webp", { type: "image/webp" }));
    const byMember = await uploadLogo(context, await loginCookie(context, "jonas"), new File([input], "logo.png", { type: "image/png" }));
    const upload = await uploadLogo(context, cookie, new File([input], "logo.png", { type: "image/png" }));

    expect(mismatched.statusCode).toBe(422);
    expect(byMember.statusCode).toBe(403);
    expect(upload.statusCode).toBe(200);
    expect(upload.json().logoUrl).toMatch(/^\/v1\/branding\/logo\.webp\?v=/);
    const logoUrl = upload.json().logoUrl as string;
    const served = await context.app.inject({ method: "GET", url: logoUrl });
    const metadata = await sharp(served.rawPayload).metadata();
    const stored = await database.readBrandingLogo();
    expect(served.statusCode).toBe(200);
    expect(served.headers["content-type"]).toBe("image/webp");
    expect(served.headers["cache-control"]).toContain("immutable");
    expect(metadata).toMatchObject({ format: "webp", width: 1024, height: 384 });
    expect(stored?.data).toEqual(served.rawPayload);

    await context.app.close();
    applications.splice(applications.indexOf(context), 1);
    const restored = await createTestApplication({ database, fixture: true });
    applications.push(restored);
    expect((await restored.app.inject({ method: "GET", url: "/v1/session" })).json().corporateIdentity.logoUrl)
      .toBe(logoUrl);

    const removeHeaders = authHeaders(await loginCookie(restored));
    delete removeHeaders["content-type"];
    const removed = await restored.app.inject({ method: "DELETE", url: "/api/v1/logos/current", headers: removeHeaders });
    expect(removed.statusCode).toBe(204);
    expect((await restored.app.inject({ method: "GET", url: "/v1/session" })).json().corporateIdentity).not.toHaveProperty("logoUrl");
    expect(await database.readBrandingLogo()).toBeUndefined();
    expect((await restored.app.inject({ method: "GET", url: logoUrl })).statusCode).toBe(404);
  }, 30_000);
});

async function loginCookie(context: Application, identifier = "maya"): Promise<string> {
  return context.signIn(identifier);
}

function update(context: Application, cookie: string | undefined, payload: Record<string, unknown>) {
  return context.app.inject({ method: "PUT", url: "/api/v1/branding-settings", headers: authHeaders(cookie), payload });
}

async function uploadLogo(context: Application, cookie: string, file: File) {
  const body = await multipart("image", file);
  return context.app.inject({
    method: "PUT",
    url: "/api/v1/logos/current",
    headers: { ...authHeaders(cookie), "content-type": body.contentType },
    payload: body.payload,
  });
}
