import { memberAccountSchema } from "./member-account-entity.js";
import { brandingLogoSchema } from "./branding-logo-entity.js";
import { chatImageSchema } from "./chat-image-entity.js";
import { spotifyConnectionSchema } from "./spotify-entity.js";
import { githubConnectionSchema } from "./github-entity.js";
import { gameGuideSchema } from "./game-guide-entity.js";
import { whiteboardImageSchema, whiteboardImageReferenceSchema } from "./whiteboard-image-entity.js";
import {
  chatMessageSchema,
  chessMatchSchema,
  coinTransactionSchema,
  conversationParticipantSchema,
  conversationSchema,
  economyAccountSchema,
  floorLayoutSchema,
  gameScoreSchema,
  meetingParticipantSchema,
  meetingSchema,
  memberSchema,
  ownedAssetSchema,
  playerGameStatisticsSchema,
  workspaceSettingsSchema,
  worldPlayerSchema,
} from "./workspace-entities.js";

export const databaseEntities = [
  memberAccountSchema,
  brandingLogoSchema,
  chatImageSchema,
  whiteboardImageSchema,
  whiteboardImageReferenceSchema,
  spotifyConnectionSchema,
  githubConnectionSchema,
  gameGuideSchema,
  memberSchema,
  floorLayoutSchema,
  conversationSchema,
  conversationParticipantSchema,
  chatMessageSchema,
  meetingSchema,
  meetingParticipantSchema,
  gameScoreSchema,
  playerGameStatisticsSchema,
  chessMatchSchema,
  economyAccountSchema,
  ownedAssetSchema,
  coinTransactionSchema,
  workspaceSettingsSchema,
  worldPlayerSchema,
];

export * from "./member-account-entity.js";
export * from "./branding-logo-entity.js";
export * from "./workspace-entities.js";
