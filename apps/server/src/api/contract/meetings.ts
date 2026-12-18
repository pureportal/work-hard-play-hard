import { cursorQuery, operation, page, timestamp } from "@pureportal/api";
import * as z from "zod";
import { meetingId, personSummary, roomId } from "./shared.js";

const TAG = "Meetings";
const AREA = "meetings";
const status = z.enum(["idle", "scheduled", "live", "ended"]);

export const meeting = z.object({
  id: z.string(),
  title: z.string(),
  webUrl: z.url(),
  status: status.describe("live while people are in it, idle when the room is empty, scheduled before a planned start, ended afterwards."),
  room: z.object({ id: z.string(), name: z.string() }),
  participants: z.array(personSummary).describe("People in the meeting right now."),
  startsAt: timestamp.nullable(),
  durationSeconds: z.number().int().nullable(),
  conversationId: z.string().nullable().describe("The meeting's chat; read it with list_messages."),
});

export type MeetingRecord = z.infer<typeof meeting>;

export const meetingsContract = {
  list: operation({
    method: "GET",
    path: "/meetings",
    operationId: "list_meetings",
    summary: "List meetings",
    description:
      "Lists the office's video meetings with their room, status and who is in them. Every meeting room has one meeting; it is live while people are in it. Filter by status or room.",
    tag: TAG,
    area: AREA,
    synonyms: ["calls", "video calls", "who is in a meeting", "standup"],
  })
    .input(z.object({ status: status.optional(), roomId: roomId.optional(), ...cursorQuery }))
    .output(page(meeting)),
  get: operation({
    method: "GET",
    path: "/meetings/{meetingId}",
    operationId: "get_meeting",
    summary: "Get a meeting",
    description: "Returns one meeting with its room, status and participants. Find meetings with list_meetings.",
    tag: TAG,
    area: AREA,
    synonyms: ["call", "video call"],
  })
    .input(z.object({ meetingId }))
    .output(meeting),
};
