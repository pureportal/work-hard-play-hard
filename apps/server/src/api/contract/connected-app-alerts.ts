import { cursorQuery, id, operation, page, timestamp } from "@pureportal/api";
import * as z from "zod";

const alert = z.object({
  connectionId: id,
  kind: z.enum(["first_call", "call_spike", "write_spike"]),
  tool: z.string().max(200),
  requestId: z.string().max(100),
  at: timestamp,
});

export const connectedAppAlertsContract = {
  list: operation({
    method: "GET",
    path: "/connected-app-alerts",
    operationId: "list_connected_app_alerts",
    summary: "List connected app alerts",
    description: "Lists unusual activity of the signed-in person's connected apps in the last 24 hours, newest first: a first call to a tool, or far more calls or changes in a day than usual.",
    tag: "Connected apps",
    area: "account",
    access: "session",
    mcp: "excluded",
    reason: "Only the person manages which apps can act for them",
  })
    .input(z.object({ ...cursorQuery }))
    .output(page(alert)),
};
