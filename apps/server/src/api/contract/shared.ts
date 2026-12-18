import * as z from "zod";

export const SLUG = "northstar";
export const TITLE = "Northstar";
export const SESSION_COOKIE = "__Host-northstar_session";

export const reference = (description: string) => z.string().min(1).max(100).describe(description);
export const memberId = reference("Member ID. Find people with list_members or get_me.");
export const roomId = reference("Room ID. Find rooms with list_rooms.");
export const conversationId = reference("Conversation ID. Find conversations with list_conversations.");
export const meetingId = reference("Meeting ID. Find meetings with list_meetings.");
export const messageId = reference("Message ID. Messages come from list_messages or search_messages.");
export const availability = z
  .enum(["available", "busy", "dnd", "away"])
  .describe("available, busy, dnd (do not disturb: blocks calls and approaches) or away.");
export const personSummary = z.object({ id: z.string(), name: z.string() });

export type EntityType = "member" | "room" | "conversation" | "message" | "meeting";

export function entityLinks(origin: string, type: EntityType, id: string) {
  return {
    uri: `${SLUG}://${type}/${encodeURIComponent(id)}`,
    webUrl: `${origin}/open/${type}/${encodeURIComponent(id)}`,
  };
}
