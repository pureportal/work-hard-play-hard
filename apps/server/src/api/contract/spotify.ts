import { operation } from "@pureportal/api";
import * as z from "zod";
import { memberId } from "./shared.js";

const TAG = "Spotify";
const AREA = "account";
const ADMINISTRATORS = "Only the owner and administrators can";
const CONNECTING = "Only the person connects and disconnects their Spotify account";
const SETTINGS = "The Spotify app decides how everyone in the office connects Spotify";
const WRITES = { limit: 20, windowMs: 60_000 };

const trackId = z.string().regex(/^[a-zA-Z0-9]{22}$/).max(22);

const connection = z.object({
  configured: z.boolean().describe("Whether the office has set up Spotify."),
  connected: z.boolean().describe("Whether your Spotify account is connected."),
  sharing: z.boolean().describe("Whether people in the office see the song you are playing."),
  needsReconnect: z.boolean(),
  error: z.string().nullable(),
  jamUrl: z.string().nullable().describe("The Jam invite shared with your song."),
});

const settingsInput = z.strictObject({
  clientId: z.string().trim().max(128).describe("Client ID of the Spotify app; empty turns Spotify off."),
  redirectUri: z.string().trim().max(2048).describe("HTTPS address ending in /v1/spotify/callback; empty when Spotify is off."),
});
const settings = z.object({
  clientId: z.string(),
  redirectUri: z.string(),
  encryptionReady: z.boolean().describe("Whether the server has the key that protects Spotify tokens."),
});

export const spotifyContract = {
  getConnection: operation({
    method: "GET",
    path: "/spotify-connections/current",
    operationId: "get_spotify_connection",
    summary: "Get your Spotify connection",
    description: "Returns whether your Spotify account is connected, whether you share the song you are playing, and your Jam invite.",
    tag: TAG,
    area: AREA,
    synonyms: ["music", "listening activity", "jam"],
  })
    .input(z.object({}))
    .output(connection),
  authorize: operation({
    method: "POST",
    path: "/spotify-connections/authorize",
    operationId: "authorize_spotify_connection",
    summary: "Connect Spotify",
    description: "Starts connecting your Spotify account and returns the Spotify page to open.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: CONNECTING,
    rateLimit: WRITES,
  })
    .input(z.object({ native: z.boolean().default(false).describe("True in the desktop and mobile apps, which open the page in a separate browser.") }))
    .output(z.object({ url: z.url() })),
  disconnect: operation({
    method: "DELETE",
    path: "/spotify-connections/current",
    operationId: "disconnect_spotify",
    summary: "Disconnect Spotify",
    description: "Disconnects your Spotify account and stops sharing the song you are playing.",
    tag: TAG,
    area: AREA,
    access: "session",
    mcp: "excluded",
    reason: CONNECTING,
    successStatus: 204,
    destructive: true,
  })
    .output(z.void()),
  updateConnection: operation({
    method: "PATCH",
    path: "/spotify-connections/current",
    operationId: "update_spotify_connection",
    summary: "Change what you share from Spotify",
    description: "Turns sharing the song you are playing on or off, and adds a Jam invite to it or removes it with null. Adding an invite needs sharing on while a song is playing.",
    tag: TAG,
    area: AREA,
    rateLimit: WRITES,
    synonyms: ["now playing", "stop sharing music", "listen together", "jam link"],
  })
    .input(z.object({
      sharing: z.boolean().optional().describe("While true, people in the office see the song you are playing."),
      jamUrl: z.string().trim().min(1).max(1024).nullable().optional().describe("Jam invite link copied from Spotify, or null to remove it."),
    }))
    .output(connection),
  play: operation({
    method: "POST",
    path: "/spotify-connections/play",
    operationId: "play_spotify_song",
    summary: "Play someone's song",
    description: "Plays the song a person is sharing on your own Spotify device. Spotify must be open there, and playing needs Spotify Premium.",
    tag: TAG,
    area: AREA,
    scope: "mcp:execute",
    openWorld: true,
    rateLimit: WRITES,
    synonyms: ["play music", "listen along", "same song"],
  })
    .input(z.object({
      memberId,
      trackId: trackId.describe("Spotify track ID of the song the person is sharing."),
    }))
    .output(z.object({ trackId })),
  getSettings: operation({
    method: "GET",
    path: "/spotify-settings",
    operationId: "get_spotify_settings",
    summary: "Get Spotify settings",
    description: `Returns the Spotify app the office uses. ${ADMINISTRATORS} read it.`,
    tag: TAG,
    area: "administration",
    access: "session",
    mcp: "excluded",
    reason: SETTINGS,
  })
    .input(z.object({}))
    .output(settings),
  updateSettings: operation({
    method: "PUT",
    path: "/spotify-settings",
    operationId: "update_spotify_settings",
    summary: "Change Spotify settings",
    description: `Sets the Spotify app the office uses, which disconnects everyone from the previous one. ${ADMINISTRATORS} change it, on plans with Spotify.`,
    tag: TAG,
    area: "administration",
    access: "session",
    mcp: "excluded",
    reason: SETTINGS,
  })
    .input(settingsInput)
    .output(settings),
};
