import { cursorQuery, operation, page } from "@pureportal/api";
import * as z from "zod";
import { characterAppearanceSchema } from "../../avatar/character-schema.js";
import { availability, memberId, roomId } from "./shared.js";

const TAG = "People";
const AREA = "people";

export const member = z.object({
  id: z.string(),
  title: z.string().describe("The person's name."),
  webUrl: z.url(),
  jobTitle: z.string(),
  email: z.string(),
  role: z.enum(["owner", "admin", "member", "guest"]),
  availability,
  online: z.boolean().describe("Whether the person has Northstar open right now."),
  floor: z.object({ id: z.string(), name: z.string() }).nullable().describe("The floor the person is on, when online."),
  room: z.object({ id: z.string(), name: z.string() }).nullable().describe("The room the person is in, when online and inside a room."),
  meetingId: z.string().nullable().describe("The live meeting the person is in."),
});

export type MemberRecord = z.infer<typeof member>;

export const peopleContract = {
  me: operation({
    method: "GET",
    path: "/me",
    operationId: "get_me",
    summary: "Get your profile",
    description: "Returns you as a member of the office: name, role, status and where you are. Use it to learn your own member ID.",
    tag: TAG,
    area: AREA,
    synonyms: ["my status", "who am I", "my profile"],
  })
    .input(z.object({}))
    .output(member),
  list: operation({
    method: "GET",
    path: "/members",
    operationId: "list_members",
    summary: "List people",
    description:
      "Lists the people in the office with their status (available, busy, dnd, away), whether they are online and which floor, room and meeting they are in. Filter by name, status, presence or room. Use get_member for one person.",
    tag: TAG,
    area: AREA,
    synonyms: ["presence", "colleagues", "team", "who is online", "availability", "coworkers"],
  })
    .input(
      z.object({
        query: z.string().max(100).optional().describe("Part of a name, job title or email address."),
        availability: availability.optional(),
        presence: z.enum(["online", "offline"]).optional(),
        roomId: roomId.optional().describe("Only people in this room right now."),
        ...cursorQuery,
      }),
    )
    .output(page(member)),
  get: operation({
    method: "GET",
    path: "/members/{memberId}",
    operationId: "get_member",
    summary: "Get a person",
    description: "Returns one person's status, whether they are online and where they are. Find people with list_members.",
    tag: TAG,
    area: AREA,
    synonyms: ["presence", "is someone available", "where is"],
  })
    .input(z.object({ memberId }))
    .output(member),
  setStatus: operation({
    method: "PUT",
    path: "/statuses/current",
    operationId: "set_status",
    summary: "Set your status",
    description:
      "Sets your status for everyone in the office: available, busy, dnd or away. dnd also declines ringing calls and stops people walking up to you. Returns your profile.",
    tag: TAG,
    area: AREA,
    synonyms: ["availability", "do not disturb", "focus", "busy", "away"],
  })
    .input(z.object({ availability }))
    .output(member),
  setCharacter: operation({
    method: "PUT",
    path: "/characters/current",
    operationId: "set_character",
    summary: "Change your character",
    description:
      "Sets how your character looks in the office: face, hairstyle, headwear, upper body, lower body and shoes. Send every part; everyone sees the change at once.",
    tag: "Characters",
    area: AREA,
    synonyms: ["avatar", "appearance", "outfit", "look"],
  })
    .input(characterAppearanceSchema)
    .output(characterAppearanceSchema),
};
