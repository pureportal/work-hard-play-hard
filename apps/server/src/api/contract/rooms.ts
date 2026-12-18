import { cursorQuery, operation, page } from "@pureportal/api";
import * as z from "zod";
import { personSummary, reference, roomId } from "./shared.js";

const TAG = "Rooms";
const AREA = "rooms";

export const room = z.object({
  id: z.string(),
  title: z.string().describe("The room's name."),
  webUrl: z.url(),
  floor: z.object({ id: z.string(), name: z.string() }),
  capacity: z.number().int(),
  meetingRoom: z.boolean().describe("Whether the room hosts video meetings."),
  canEnter: z.boolean().describe("Whether you may enter the room."),
  occupants: z.array(personSummary).describe("People in the room right now."),
  meetingId: z.string().nullable().describe("The room's meeting, for meeting rooms."),
});

export type RoomRecord = z.infer<typeof room>;

export const roomsContract = {
  list: operation({
    method: "GET",
    path: "/rooms",
    operationId: "list_rooms",
    summary: "List rooms",
    description:
      "Lists the office's rooms with their floor, capacity, who is in them right now and whether they are meeting rooms. Filter by name or floor.",
    tag: TAG,
    area: AREA,
    synonyms: ["spaces", "offices", "meeting rooms", "floor plan", "who is where"],
  })
    .input(
      z.object({
        query: z.string().min(1).max(100).optional().describe("Part of a room name."),
        floorId: reference("Floor ID from a room's floor.").optional(),
        ...cursorQuery,
      }),
    )
    .output(page(room)),
  get: operation({
    method: "GET",
    path: "/rooms/{roomId}",
    operationId: "get_room",
    summary: "Get a room",
    description: "Returns one room with its floor, capacity, occupants and meeting. Find rooms with list_rooms.",
    tag: TAG,
    area: AREA,
    synonyms: ["space", "meeting room", "who is in"],
  })
    .input(z.object({ roomId }))
    .output(room),
};
