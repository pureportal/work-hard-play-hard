import { actorOf, ApiError, type ApiContext } from "@pureportal/api";
import type { ChatMessage, Conversation, Meeting, Member, WorldPlayer } from "@workhard/shared";
import { roomAccessAllows } from "@workhard/shared";
import type { Membership } from "../../identity/membership.js";
import type { MemberSession, Viewers } from "../../identity/viewers.js";
import type { WorkspaceStore } from "../../store.js";
import type { WorldRuntime } from "../../world/world-runtime.js";
import type { ConversationRecord, MessageRecord } from "../contract/conversations.js";
import type { MeetingRecord } from "../contract/meetings.js";
import type { MemberRecord } from "../contract/people.js";
import type { RoomRecord } from "../contract/rooms.js";
import { entityLinks, type EntityType } from "../contract/shared.js";

const TITLE_LENGTH = 80;

export interface OfficeOptions {
  origin: string;
  store: WorkspaceStore;
  runtime: WorldRuntime;
  membership: Membership;
  viewers: Viewers;
}

export class Office {
  constructor(readonly options: OfficeOptions) {}

  get store(): WorkspaceStore {
    return this.options.store;
  }

  get runtime(): WorldRuntime {
    return this.options.runtime;
  }

  async memberId(context: ApiContext): Promise<string> {
    const actor = actorOf(context);
    if (actor.tenantId && actor.tenantId !== await this.options.membership.organizationId()) {
      throw new ApiError("forbidden", "This access belongs to another office. Connect again to this office.");
    }
    const member = await this.options.viewers.apiMember(actor.userId);
    if (!member) throw new ApiError("forbidden", "You are not a member of this office.");
    return member.id;
  }

  async administratorId(context: ApiContext): Promise<string> {
    const memberId = await this.memberId(context);
    if (!this.store.canManageGlobalSettings(memberId)) {
      throw new ApiError("forbidden", "Only the owner and administrators can manage server settings.");
    }
    return memberId;
  }

  async session(context: ApiContext): Promise<MemberSession> {
    const session = await this.options.viewers.session(context.reqHeaders ?? new Headers());
    if (!session) throw new ApiError("unauthorized", "Sign in to continue.");
    return session;
  }

  webUrl(type: EntityType, id: string): string {
    return entityLinks(this.options.origin, type, id).webUrl;
  }

  person(memberId: string): { id: string; name: string } {
    return { id: memberId, name: this.store.getMember(memberId)?.name ?? "Former member" };
  }

  players(): Map<string, WorldPlayer> {
    return new Map(this.runtime.serializePlayers().map((player) => [player.userId, player]));
  }

  member(member: Member, players: Map<string, WorldPlayer>): MemberRecord {
    const visible = this.store.getVisibleMember(member.id) ?? member;
    const player = member.online ? players.get(member.id) : undefined;
    const floor = player ? this.store.getFloor(player.floorId) : undefined;
    const room = player?.roomId ? this.store.getRoom(player.roomId) : undefined;
    const meeting = this.store.getMeetings().find((candidate) => candidate.status === "live" && candidate.participantIds.includes(member.id));
    return {
      id: member.id,
      title: member.name,
      webUrl: this.webUrl("member", member.id),
      jobTitle: member.title,
      email: member.email,
      role: member.role,
      availability: visible.availability,
      online: member.online,
      floor: floor ? { id: floor.id, name: floor.name } : null,
      room: room ? { id: room.id, name: room.name } : null,
      meetingId: meeting?.id ?? null,
    };
  }

  requireMember(memberId: string): Member {
    const member = this.store.getMember(memberId);
    if (!member) throw new ApiError("not_found", "No such person. Find people with list_members.");
    return member;
  }

  room(roomId: string, viewerId: string, players: Map<string, WorldPlayer>): RoomRecord {
    const room = this.store.getRoom(roomId);
    const floor = room && this.store.getFloor(room.floorId);
    if (!room || !floor) throw new ApiError("not_found", "No such room. Find rooms with list_rooms.");
    const occupants = this.store.getMembers()
      .filter((member) => member.online && players.get(member.id)?.roomId === room.id)
      .map((member) => this.person(member.id));
    const meeting = this.store.getMeetings().find((candidate) => candidate.location.roomId === room.id);
    return {
      id: room.id,
      title: room.name,
      webUrl: this.webUrl("room", room.id),
      floor: { id: floor.id, name: floor.name },
      capacity: room.capacity,
      meetingRoom: room.meetingRoom === true,
      canEnter: roomAccessAllows(room, viewerId, this.store.getGameSettings(), this.store.getOrganisation()),
      occupants,
      meetingId: meeting?.id ?? null,
    };
  }

  conversation(conversation: Conversation, viewerId: string): ConversationRecord {
    const otherId = conversation.type === "direct" ? conversation.participantIds?.find((id) => id !== viewerId) : undefined;
    const meeting = conversation.meetingId ? this.store.getMeeting(conversation.meetingId) : undefined;
    const participantIds = conversation.type === "direct" ? conversation.participantIds ?? [] : meeting?.participantIds ?? [];
    const lastMessage = this.messagesOf(conversation.id).at(-1);
    return {
      id: conversation.id,
      title: otherId ? this.person(otherId).name : conversation.name,
      webUrl: this.webUrl("conversation", conversation.id),
      type: conversation.type,
      participants: participantIds.map((id) => this.person(id)),
      roomId: conversation.roomId ?? null,
      meetingId: conversation.meetingId ?? null,
      lastMessageAt: lastMessage?.createdAt ?? null,
    };
  }

  readableConversation(conversationId: string, viewerId: string): Conversation {
    const conversation = this.store.getConversation(conversationId);
    if (!conversation || !this.store.canAccessConversation(viewerId, conversationId)) {
      throw new ApiError("not_found", "No such conversation. Find conversations with list_conversations.");
    }
    return conversation;
  }

  messagesOf(conversationId: string): ChatMessage[] {
    return this.store.getMessages().filter((message) => message.conversationId === conversationId);
  }

  message(message: ChatMessage): MessageRecord {
    const images = message.attachments ?? [];
    const text = message.body || images.map((image) => image.name).join(", ");
    return {
      id: message.id,
      ...entityLinks(this.options.origin, "message", message.id),
      title: text.length > TITLE_LENGTH ? `${text.slice(0, TITLE_LENGTH - 1)}…` : text,
      createdAt: message.createdAt,
      updatedAt: message.createdAt,
      conversationId: message.conversationId,
      author: this.person(message.userId),
      body: message.body,
      images: images.map((image) => ({ id: image.id, name: image.name, mimeType: image.mimeType, size: image.size })),
    };
  }

  meeting(meeting: Meeting): MeetingRecord {
    const room = this.store.getRoom(meeting.location.roomId);
    const conversation = this.store.getConversations().find((candidate) => candidate.meetingId === meeting.id);
    return {
      id: meeting.id,
      title: meeting.title,
      webUrl: this.webUrl("meeting", meeting.id),
      status: meeting.status,
      room: { id: meeting.location.roomId, name: room?.name ?? meeting.title },
      participants: meeting.participantIds.map((id) => this.person(id)),
      startsAt: meeting.startsAt ?? null,
      durationSeconds: meeting.durationMinutes ? meeting.durationMinutes * 60 : null,
      conversationId: conversation?.id ?? null,
    };
  }

  visibleMeeting(meetingId: string, viewerId: string): Meeting {
    const meeting = this.store.getMeeting(meetingId);
    if (!meeting || !this.store.canViewMeeting(viewerId, meeting)) {
      throw new ApiError("not_found", "No such meeting. Find meetings with list_meetings.");
    }
    return meeting;
  }
}
