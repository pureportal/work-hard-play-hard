import { generateOpenApiDocument } from "@pureportal/api";
import { connectionsContract } from "@pureportal/server";
import { eventTypesOf, webhookContract, webhooksDocument } from "@pureportal/webhooks";
import { northstarEvents } from "../events.js";
import { administrationContract } from "./administration.js";
import { boardsContract } from "./boards.js";
import { connectedAppAlertsContract } from "./connected-app-alerts.js";
import { conversationsContract } from "./conversations.js";
import { githubContract } from "./github.js";
import { guideContract } from "./guide.js";
import { meetingsContract } from "./meetings.js";
import { peopleContract } from "./people.js";
import { planContract } from "./plan.js";
import { roomsContract } from "./rooms.js";
import { signInContract } from "./sign-in.js";
import { SESSION_COOKIE, TITLE } from "./shared.js";
import { spotifyContract } from "./spotify.js";

export const contract = {
  people: peopleContract,
  rooms: roomsContract,
  conversations: conversationsContract,
  meetings: meetingsContract,
  guide: guideContract,
  administration: administrationContract,
  signIn: signInContract,
  plan: planContract,
  spotify: spotifyContract,
  github: githubContract,
  boards: boardsContract,
  connectedAppAlerts: connectedAppAlertsContract,
  ...connectionsContract,
  ...webhookContract(eventTypesOf(northstarEvents)),
};

export function northstarDocument() {
  return generateOpenApiDocument(contract, {
    title: TITLE,
    version: "1",
    description: "Presence, rooms, chat, meetings, boards, connected accounts and administration of a Northstar office.",
    session: { cookie: SESSION_COOKIE },
    webhooks: webhooksDocument(northstarEvents),
  });
}
