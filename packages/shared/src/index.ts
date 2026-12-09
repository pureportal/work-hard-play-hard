import type { OrganisationEdit, OrganisationState } from "./organisation.js";
export * from "./organisation.js";
export * from "./room-permissions.js";
export * from "./room-presets.js";
import type { AssetRotation } from "./assets.js";
import type { PlayerRoomAccessibility } from "./room-accessibility.js";
export * from "./room-accessibility.js";
export * from "./spawn-placement.js";
export * from "./meetings.js";
import type { SpotifyEvent } from "./spotify.js";
export * from "./spotify.js";
export * from "./github.js";
import type { WorkObjectEdit } from "./work-objects.js";
import type { CharacterAppearance } from "./character.js";
import type { GameBot } from "./game-bot.js";
import type { FloorLayout, RoomSettings } from "./building.js";
import type {
  ChessLobbyState,
  ChessMatchSettings,
  ChessMatchView,
  ChessMoveInput,
} from "./chess.js";
import type { CoinTransaction, GameCoinReward, GameSettings, PlayerEconomy } from "./economy.js";
import type { Position } from "./geometry.js";
import type { SpecialPropUse } from "./special-props.js";
export * from "./special-props.js";
import { FALLING_BLOCKS_DEFINITION_ID, type FallingBlocksGameState, type FallingBlocksSpectatorState, type FallingBlocksCommand, type FallingBlocksSettings, type FallingBlocksRoundState, type FallingBlocksSpecialCounts, type FallingBlocksStatistics } from "./falling-blocks.js";
import {
  TIC_TAC_TOE_DEFINITION_ID,
  type TicTacToeCommand,
  type TicTacToeGameState,
  type TicTacToeVariantId,
} from "./tic-tac-toe.js";
import type {
  GlobalKidnappingSettings,
  KidnappingConfiguration,
  PlayerKidnappingSettings,
} from "./kidnapping.js";

export * from "./building.js";
export * from "./character.js";
export * from "./character-composition.js";
export * from "./assets.js";
export * from "./work-objects.js";
export * from "./whiteboard.js";
export * from "./asset-placement.js";
export * from "./asset-move.js";
export * from "./asset-placement-messages.js";
export * from "./flooring.js";
export * from "./layout-placement.js";
export * from "./geometry.js";
export * from "./floor-portals.js";
export * from "./room-detection.js";
export * from "./economy.js";
export * from "./public-economy.js";
export * from "./project-layout.js";
export * from "./player-asset-placement.js";
export * from "./kidnapping.js";
export * from "./falling-blocks.js";
export { FallingBlocksGame } from "./falling-blocks-engine.js";
export { FallingBlocksScoring } from "./falling-blocks-scoring.js";
export { rotateCells, rotationKicks } from "./falling-blocks-rotation.js";
export type { FallingBlocksRotation } from "./falling-blocks-rotation.js";
export { FALLING_BLOCKS_ATTACK_DELAY_MS, FALLING_BLOCKS_WIDTH, FALLING_BLOCKS_HEIGHT, FALLING_BLOCKS_SPEED_STEP_MS, FALLING_BLOCKS_HARD_ROW_INTERVAL_MS } from "./falling-blocks-rules.js";
export * from "./chess.js";
export * from "./tic-tac-toe.js";
export * from "./game-area.js";
export * from "./game-bot.js";

export type Availability = "available" | "busy" | "dnd" | "away";

export const PROXIMITY_INTERACTION_RADIUS = 80;
export const PROXIMITY_GROUP_REACH_RADIUS = 96;
export const GONG_INTERACTION_RANGE = 72;
export const GONG_COOLDOWN_MS = 30_000;

export const REACTION_KINDS = ["wave", "heart", "celebrate", "thumbs_up", "laugh", "clap"] as const;

export type ReactionKind = typeof REACTION_KINDS[number];

export type GroupReactionKind = "high_five" | "love";

export type ReactionScope =
  | { type: "floor"; floorId: string }
  | { type: "meeting"; meetingId: string };

export interface GongRing {
  id: string;
  objectId: string;
  userId: string;
  floorId: string;
  rungAt: number;
  cooldownUntil: number;
}

export type MemberRole = "owner" | "admin" | "member" | "guest";

export interface RegistrationSettings {
  enabled: boolean;
  invitationRequired: boolean;
  whitelistedDomains: string[];
  defaultRole: Exclude<MemberRole, "owner">;
}

export type AuthenticationLayout = "split" | "centered";

export interface CorporateIdentitySettings {
  applicationName: string;
  primaryColor: string;
  secondaryColor: string;
  authenticationLayout: AuthenticationLayout;
}

export interface CorporateIdentity extends CorporateIdentitySettings {
  logoUrl?: string;
}

export const DEFAULT_CORPORATE_IDENTITY: CorporateIdentity = {
  applicationName: "Northstar",
  primaryColor: "#6757e8",
  secondaryColor: "#ee9571",
  authenticationLayout: "split",
};

const EMAIL_DOMAIN_PATTERN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

export function normalizeEmailDomain(domain: string): string {
  return domain.normalize("NFC").trim().toLowerCase();
}

export function isValidEmailDomain(domain: string): boolean {
  return EMAIL_DOMAIN_PATTERN.test(normalizeEmailDomain(domain));
}

export function getEmailDomain(email: string): string {
  const separator = email.lastIndexOf("@");
  return separator < 0 ? "" : normalizeEmailDomain(email.slice(separator + 1));
}

export * from "./personal-spaces.js";
export * from "./server-settings.js";

export const MEMBER_PERMISSIONS = ["manage_members"] as const;
export type MemberPermission = typeof MEMBER_PERMISSIONS[number];

export function permissionsForMemberRole(role: MemberRole): MemberPermission[] {
  return role === "owner" || role === "admin" ? ["manage_members"] : [];
}

export function hasMemberPermission(member: Pick<Member, "permissions">, permission: MemberPermission): boolean {
  return member.permissions.includes(permission);
}

export interface Team {
  id: string;
  name: string;
  slug: string;
  accent: string;
}

export interface Office {
  id: string;
  teamId: string;
  name: string;
}

export interface Floor {
  id: string;
  officeId: string;
  name: string;
  level: number;
  width: number;
  height: number;
  spawn: Position;
  background: string;
}

export interface Member {
  id: string;
  name: string;
  initials: string;
  character: CharacterAppearance;
  email: string;
  title: string;
  role: MemberRole;
  permissions: MemberPermission[];
  color: string;
  availability: Availability;
  online: boolean;
  floorId?: string;
  activity?: string;
  position?: Position;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export interface SessionState {
  setupRequired: boolean;
  user: AuthUser | null;
  member: boolean;
  organizationId: string | null;
  corporateIdentity: CorporateIdentity;
}

export type SignInProviderTemplate = "entra" | "google_workspace" | "okta" | "keycloak" | "authentik" | "generic";

export interface SignInConnection {
  template: SignInProviderTemplate;
  issuer: string;
  clientId: string;
  newAccountRole: Exclude<MemberRole, "owner" | "admin"> | null;
}

export interface SignInConnectionUpdate extends SignInConnection {
  clientSecret: string | null;
}

export type ConversationType = "team" | "room" | "direct" | "meeting";

export interface Conversation {
  id: string;
  name: string;
  type: ConversationType;
  participantIds?: string[];
  roomId?: string;
  meetingId?: string;
  unread: number;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  userId: string;
  body: string;
  createdAt: string;
  sequence: number;
  attachments?: ChatAttachment[];
}

export interface ChatAttachment {
  id: string;
  type: "image";
  name: string;
  mimeType: "image/png" | "image/jpeg" | "image/gif" | "image/webp";
  size: number;
  url: string;
}

interface MeetingDetails {
  id: string;
  title: string;
  startsAt?: string;
  durationMinutes?: number;
  status: "idle" | "scheduled" | "live" | "ended";
  participantIds: string[];
}

export type Meeting = MeetingDetails & { location: { type: "room"; roomId: string } };

export interface MiniGameDefinition {
  id: string;
  name: string;
  accent: string;
  assetId: string;
}


export interface GameScore {
  id: string;
  roundId: string;
  definitionId: string;
  userId: string;
  score: number;
  lines: number;
  level: number;
  mode: "solo" | "multiplayer";
  playerCount: number;
  placement: number;
  won: boolean;
  playedAt: string;
  fallingBlocks?: FallingBlocksSpecialCounts;
}

export interface PlayerGameStatistics {
  definitionId: string;
  userId: string;
  gamesPlayed: number;
  multiplayerGamesPlayed: number;
  multiplayerWins: number;
  highestScore: number;
  highestLines: number;
  totalScore: number;
  totalLines: number;
  fallingBlocks?: FallingBlocksStatistics;
  holdsCrown?: true;
}

export interface GameLobbyState {
  definitionId: string;
  objectId: string;
  floorId: string;
  participantIds: string[];
  capacity: number;
}

export interface GameRoundParticipantState {
  userId: string;
  score: number;
  lines: number;
  level: number;
  status: "playing" | "finished";
  placement?: number;
  fallingBlocks?: FallingBlocksSpecialCounts;
}

export interface GameRoundState {
  id: string;
  definitionId: string;
  objectId: string;
  floorId: string;
  startedAt: string;
  status: "playing" | "completed";
  participants: GameRoundParticipantState[];
  fallingBlocks?: FallingBlocksRoundState;
  completedAt?: string;
  winnerUserId?: string;
}

export interface WorkspaceAccessData {
  conversations: Conversation[];
  messages: ChatMessage[];
  meetings: Meeting[];
}

export interface BootstrapData extends WorkspaceAccessData {
  organisation: OrganisationState;
  currentUserId: string;
  corporateIdentity: CorporateIdentity;
  team: Team;
  office: Office;
  floors: Floor[];
  members: Member[];
  layouts: FloorLayout[];
  miniGames: MiniGameDefinition[];
  scores: GameScore[];
  gameStatistics: PlayerGameStatistics[];
  economy: PlayerEconomy;
  publicEconomy: import("./public-economy.js").PublicEconomy;
  gameSettings: GameSettings;
  kidnapping: KidnappingConfiguration;
  registrationSettings?: RegistrationSettings;
}

export interface WorldPlayer {
  userId: string;
  floorId: string;
  x: number;
  y: number;
  destination?: { floorId: string; x: number; y: number };
  facing: "up" | "down" | "left" | "right";
  availability: Availability;
  roomId?: string;
  connected: boolean;
  seat?: {
    objectId: string;
    interactionId: string;
  };
  wavingUntil?: number;
  carriedByUserId?: string;
  proximity?: {
    microphone: boolean;
    camera: boolean;
    callId?: string;
  };
}

export interface WorldSnapshot {
  type: "world.snapshot";
  tick: number;
  floorId: string;
  layoutRevision: number;
  players: WorldPlayer[];
}

export type CallDirection = "incoming" | "outgoing";
export type CallState = "ringing" | "accepted" | "ended" | "declined" | "missed";

export interface RoomKnock {
  id: string;
  roomId: string;
  requesterUserId: string;
  expiresAt: string;
}

export type RoomKnockState = "pending" | "accepted" | "declined" | "expired";

export type GameState = FallingBlocksGameState | TicTacToeGameState | import("./arcade-games.js").ArcadeGameState;
export type GameCommand = FallingBlocksCommand | TicTacToeCommand | import("./arcade-games.js").ArcadeCommand;

export type ServerEvent =
  | { type: "organisation.updated"; organisation: OrganisationState }
  | SpotifyEvent
  | WorldSnapshot
  | { type: "command.ack"; requestId: string }
  | { type: "work.saved"; requestId: string }
  | { type: "session.ready"; userId: string; floorId: string }
  | { type: "session.synced" }
  | { type: "workspace.snapshot"; data: BootstrapData }
  | { type: "corporate_identity.updated"; corporateIdentity: CorporateIdentity }
  | { type: "presence.changed"; member: Member }
  | { type: "conversation.created"; conversation: Conversation }
  | { type: "chat.message_created"; message: ChatMessage }
  | { type: "chat.ack"; requestId: string; messageId: string }
  | { type: "layout.updated"; layout: FloorLayout; requestId?: string }
  | { type: "floor.updated"; floor: Floor }
  | { type: "player.rescued"; requestId: string; floorId: string }
  | { type: "room.accessibility"; accessibility: PlayerRoomAccessibility }
  | { type: "workspace.access_updated"; access: WorkspaceAccessData }
  | { type: "layout.conflict"; requestId: string; revision: number }
  | { type: "room.knock_requested"; knock: RoomKnock }
  | { type: "room.knock_state"; knock: RoomKnock; state: RoomKnockState; responderUserId?: string }
  | { type: "room.access_snapshot"; roomIds: string[] }
  | { type: "room.access_revoked"; roomId: string }
  | { type: "interaction.wave"; fromUserId: string; toUserId: string; floorId: string }
  | { type: "interaction.reaction"; id: string; userId: string; reaction: ReactionKind; scope: ReactionScope }
  | { type: "interaction.group_reaction"; id: string; kind: GroupReactionKind; userIds: [string, string]; floorId: string }
  | { type: "interaction.gong_rang"; ring: GongRing }
  | { type: "interaction.prop_used"; use: SpecialPropUse }
  | { type: "interaction.gong_cooldown"; objectId: string; floorId: string; cooldownUntil: number }
  | { type: "call.state"; callId: string; peerUserId: string; direction: CallDirection; state: CallState }
  | { type: "proximity.media_state"; session: import("./media.js").ProximityMediaSession }
  | { type: "proximity.left"; sessionId: string }
  | { type: "proximity.signal"; sessionId: string; fromSessionId: string; signal: import("./media.js").MediaSignal }
  | { type: "meeting.updated"; meeting: Meeting }
  | { type: "meeting.joined"; requestId: string; meeting: Meeting; session: import("./meetings.js").MeetingMediaSession }
  | { type: "meeting.left"; requestId?: string; meetingId: string; sessionId: string }
  | { type: "meeting.media_state"; session: import("./meetings.js").MeetingMediaSession }
  | { type: "meeting.signal"; sessionId: string; fromSessionId: string; signal: import("./media.js").MediaSignal }
  | { type: "meeting.invited"; invitation: import("./meetings.js").MeetingInvitation }
  | { type: "meeting.invitation_sent"; requestId: string; invitation: import("./meetings.js").MeetingInvitation }
  | { type: "game.lobby_updated"; lobby: GameLobbyState }
  | { type: "game.round_started"; round: GameRoundState }
  | { type: "game.round_updated"; round: GameRoundState }
  | { type: "game.spectator_state"; roundId: string; boards: Array<{ userId: string; state: FallingBlocksSpectatorState }> }
  | {
    type: "game.round_completed";
    round: GameRoundState;
    scores: GameScore[];
    statistics: PlayerGameStatistics[];
    coinRewards: GameCoinReward[];
  }
  | { type: "economy.updated"; economy: PlayerEconomy; requestId?: string; transaction?: CoinTransaction }
  | { type: "public_economy.updated"; economy: import("./public-economy.js").PublicEconomy; requestId?: string }
  | { type: "project.preview"; requestId: string; project: import("./public-economy.js").BuildProject }
  | { type: "project.submitted"; requestId: string; proposalId?: string }
  | { type: "game.settings_updated"; settings: GameSettings }
  | { type: "chess.lobby_updated"; lobby: ChessLobbyState }
  | { type: "chess.lobby_closed"; definitionId: ChessLobbyState["definitionId"] }
  | { type: "chess.waiting_updated"; objectIds: string[] }
  | { type: "chess.match_state"; match: ChessMatchView }
  | { type: "chess.match_closed"; matchId: string }
  | { type: "kidnapping.global_settings_updated"; settings: GlobalKidnappingSettings }
  | { type: "kidnapping.player_settings_updated"; settings: PlayerKidnappingSettings }
  | { type: "kidnapping.started"; carrierUserId: string; carriedUserId: string }
  | { type: "kidnapping.ended"; carrierUserId: string; carriedUserId: string; reason: KidnappingEndReason }
  | GameState
  | { type: "command.error"; requestId?: string; code: string; message: string };

export type ClientCommand =
  | { type: "organisation.edit"; requestId: string; baseRevision: number; edit: OrganisationEdit }
  | { type: "movement.input"; sequence: number; dx: number; dy: number }
  | { type: "movement.set_destination"; requestId: string; floorId: string; x: number; y: number }
  | { type: "player.rescue"; requestId: string }
  | { type: "movement.stop"; requestId: string }
  | { type: "movement.approach_user"; requestId: string; targetUserId: string }
  | { type: "kidnapping.start"; requestId: string; targetUserId: string }
  | { type: "kidnapping.stop"; requestId: string }
  | { type: "kidnapping.global_settings_update"; requestId: string; settings: GlobalKidnappingSettings }
  | { type: "kidnapping.player_settings_update"; requestId: string; settings: PlayerKidnappingSettings }
  | { type: "presence.set_availability"; requestId: string; availability: Availability }
  | { type: "presence.set_idle"; requestId: string; idle: boolean }
  | { type: "proximity.set_media"; requestId: string; sessionId: string; microphone: boolean; camera: boolean }
  | { type: "proximity.leave"; requestId: string; sessionId: string }
  | { type: "proximity.signal"; requestId: string; sessionId: string; targetSessionId: string; signal: import("./media.js").MediaSignal }
  | { type: "chat.send"; requestId: string; conversationId: string; body: string }
  | { type: "player_asset.purchase_place"; requestId: string; baseRevision: number; assetId: string; position: Position; variantId: string; rotation: AssetRotation; draftId?: string; proposalId?: string }
  | { type: "player_asset.place"; requestId: string; baseRevision: number; ownedAssetId: string; position: Position; variantId: string; rotation: AssetRotation }
  | { type: "player_asset.move"; requestId: string; baseRevision: number; objectId: string; position: Position; variantId: string; rotation: AssetRotation }
  | { type: "player_asset.remove"; requestId: string; baseRevision: number; objectId: string }
  | { type: "economy.claim_daily"; requestId: string }
  | { type: "economy.purchase_asset"; requestId: string; assetId: string }
  | { type: "economy.donate"; requestId: string; fundId: string; amount: number }
  | { type: "economy.sell_asset"; requestId: string; ownedAssetId: string }
  | { type: "economy.donate_asset"; requestId: string; ownedAssetId: string; fundId: string }
  | { type: "project.edit"; requestId: string; baseRevision: number; fundId: string; draftId?: string; proposalId?: string; edit: import("./public-economy.js").ProjectEdit }
  | { type: "project.submit"; requestId: string; draftId: string; title: string; proposalId?: string }
  | { type: "public_economy.propose"; requestId: string; title: string; action: Exclude<import("./public-economy.js").PublicAction, { kind: "project" }> }
  | { type: "public_economy.vote"; requestId: string; proposalId: string; approve: boolean }
  | { type: "public_economy.execute"; requestId: string; proposalId: string }
  | { type: "public_economy.cancel"; requestId: string; proposalId: string }
  | { type: "game.settings_update"; requestId: string; settings: GameSettings }
  | { type: "asset.interact"; requestId: string; objectId: string; interactionId: string }
  | { type: "work.update"; requestId: string; objectId: string; baseRevision: number; edit: WorkObjectEdit }
  | { type: "work.approach"; requestId: string; objectId: string }
  | { type: "seat.leave"; requestId: string }
  | { type: "room.update_settings"; requestId: string; baseRevision: number; roomId: string; settings: RoomSettings }
  | { type: "room.inspect_access"; requestId: string; userId: string | null }
  | { type: "room.knock"; requestId: string; roomId: string }
  | { type: "room.knock_respond"; requestId: string; knockId: string; accept: boolean }
  | { type: "interaction.wave"; requestId: string; targetUserId: string }
  | { type: "interaction.react"; requestId: string; reaction: ReactionKind }
  | { type: "interaction.ring_gong"; requestId: string; objectId: string }
  | { type: "interaction.use_prop"; requestId: string; objectId: string }
  | { type: "call.request"; requestId: string; targetUserId: string }
  | { type: "call.respond"; requestId: string; callId: string; accept: boolean }
  | { type: "call.end"; requestId: string; callId: string }
  | { type: "meeting.join"; requestId: string; meetingId: string; invitationId?: string }
  | { type: "meeting.leave"; requestId: string; meetingId: string; sessionId: string }
  | { type: "meeting.media"; requestId: string; sessionId: string; microphone: boolean; camera: boolean; screen: boolean }
  | { type: "meeting.signal"; requestId: string; sessionId: string; targetSessionId: string; signal: import("./media.js").MediaSignal }
  | { type: "meeting.invite"; requestId: string; sessionId: string; targetUserId: string }
  | { type: "meeting.lock"; requestId: string; sessionId: string; locked: boolean }
  | { type: "game.start"; requestId: string; definitionId: typeof FALLING_BLOCKS_DEFINITION_ID; objectId: string; solo?: boolean; settings?: FallingBlocksSettings }
  | { type: "game.start"; requestId: string; definitionId: typeof TIC_TAC_TOE_DEFINITION_ID; objectId: string; variantId: TicTacToeVariantId; bot?: GameBot }
  | { type: "game.start"; requestId: string; definitionId: import("./arcade-games.js").ArcadeGameId; objectId: string; solo?: boolean }
  | { type: "game.end"; requestId: string; roundId: string }
  | { type: "game.command"; requestId: string; roundId: string; command: FallingBlocksCommand; sequence: number; inputSessionId: string }
  | { type: "game.command"; requestId: string; roundId: string; command: TicTacToeCommand }
  | { type: "game.command"; requestId: string; roundId: string; command: import("./arcade-games.js").ArcadeCommand }
  | { type: "chess.match_create"; requestId: string; settings: ChessMatchSettings }
  | { type: "chess.match_join"; requestId: string; matchId: string }
  | { type: "chess.match_open"; requestId: string; matchId: string }
  | { type: "chess.match_close"; requestId: string; matchId: string }
  | { type: "chess.match_cancel"; requestId: string; matchId: string }
  | { type: "chess.move"; requestId: string; matchId: string; move: ChessMoveInput }
  | { type: "chess.resign"; requestId: string; matchId: string }
  | { type: "chess.draw_offer"; requestId: string; matchId: string }
  | { type: "chess.draw_claim"; requestId: string; matchId: string; move?: ChessMoveInput }
  | { type: "chess.draw_respond"; requestId: string; matchId: string; accept: boolean };

export type KidnappingEndReason = "cancelled" | "interrupted" | "access_revoked";
export * from "./media.js";
export * from "./game-guide.js";
export * from "./arcade-games.js";
