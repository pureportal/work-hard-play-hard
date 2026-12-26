import { act, cleanup, fireEvent, render } from "@testing-library/react";
import type { SessionState } from "@workhard/shared";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createTestCorporateIdentity } from "./test-fixtures";
import { trackCommand, UsageAnalytics } from "./usage-analytics";

const session: SessionState = {
  setupRequired: false,
  user: { id: "maya", name: "Maya", email: "maya@example.com" },
  member: true,
  organizationId: "org",
  corporateIdentity: createTestCorporateIdentity(),
  legal: { operator: "Alder Works", privacy: "https://office.example/auth/legal/privacy" },
  analytics: { provider: "mimorii", url: "/mimorii", site: "mim_site_test" },
};

const notice = () => [...document.querySelectorAll("*")].find((element) => element.shadowRoot?.querySelector("section"))?.shadowRoot;
const sentEvents = (requests: ReturnType<typeof vi.fn>) => requests.mock.calls.map(([, init]) => String((init as RequestInit | undefined)?.body)).join("\n");

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 204 })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("measures nothing until a member agrees, then reports what they do without its content", async () => {
  const requests = vi.mocked(fetch);
  render(<UsageAnalytics session={session} />);
  trackCommand({ type: "meeting.join", requestId: "1", meetingId: "board-meeting" });
  expect(requests).not.toHaveBeenCalled();
  expect(localStorage).toHaveLength(0);
  expect(notice()?.textContent).toContain("Alder Works");
  expect(notice()?.querySelector("a")?.href).toBe(session.legal!.privacy);

  const allow = [...notice()!.querySelectorAll("button")].find(({ textContent }) => textContent === "Allow")!;
  await act(async () => { fireEvent.click(allow); });
  trackCommand({ type: "meeting.join", requestId: "2", meetingId: "board-meeting" });
  trackCommand({ type: "movement.stop", requestId: "3" });

  await vi.waitFor(() => expect(sentEvents(requests)).toContain("Meeting joined"));
  expect(sentEvents(requests)).not.toContain("board-meeting");
  expect(requests.mock.calls.every(([url]) => String(url).startsWith(`${window.location.origin}/mimorii/`))).toBe(true);
});

it("stays away from people who are not signed in", () => {
  render(<UsageAnalytics session={{ ...session, user: null, member: false }} />);
  expect(notice()).toBeUndefined();
});
