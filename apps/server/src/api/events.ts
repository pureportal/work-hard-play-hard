import { defineEvents } from "@pureportal/webhooks";
import * as z from "zod";
import { availability, SLUG } from "./contract/shared.js";

const room = z.object({ id: z.string(), name: z.string() });

export const northstarEvents = defineEvents(SLUG, [
  {
    type: "northstar.message.posted",
    description: "Someone posted a chat message. Read the message with get_message.",
    data: z.object({
      conversationId: z.string(),
      conversationType: z.enum(["team", "room", "direct", "meeting"]),
      authorId: z.string(),
      authorName: z.string(),
    }),
  },
  {
    type: "northstar.meeting.started",
    description: "The first person joined a meeting.",
    data: z.object({ room }),
  },
  {
    type: "northstar.meeting.ended",
    description: "The last person left a meeting.",
    data: z.object({ room }),
  },
  {
    type: "northstar.presence.changed",
    description: "Someone set their status.",
    data: z.object({ memberId: z.string(), availability }),
  },
]);
