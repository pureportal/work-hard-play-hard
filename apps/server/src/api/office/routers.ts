import { randomUUID } from "node:crypto";
import { implement } from "@orpc/server";
import { ApiError, guard, setLocation, type ApiContext } from "@pureportal/api";
import type { ChatMessage } from "@workhard/shared";
import { normalizeChatImageName, type ChatImageStore } from "../../chat/chat-images.js";
import { detectImageMimeType } from "../../images/image-input.js";
import { conversationsContract } from "../contract/conversations.js";
import { meetingsContract } from "../contract/meetings.js";
import { peopleContract } from "../contract/people.js";
import { roomsContract } from "../contract/rooms.js";
import type { OfficeEvents } from "./events.js";
import type { Office } from "./office.js";
import { keyedPage, newestFirst, sortableName } from "./paging.js";

const SEPARATOR = "\u0000";
const MEETING_ORDER = { live: "0", scheduled: "1", idle: "2", ended: "3" } as const;

export interface OfficeServices {
  events: OfficeEvents;
  chatImages: ChatImageStore;
  persist: () => Promise<void>;
}

export function officeRouters(office: Office, { events, chatImages, persist }: OfficeServices) {
  const { store, runtime } = office;

  const people = implement(peopleContract).$context<ApiContext>().use(guard);
  const peopleRouter = implement(peopleContract).$context<ApiContext>().router({
    me: people.me.handler(async ({ context }) => {
      const memberId = await office.memberId(context);
      return office.member(office.requireMember(memberId), office.players());
    }),
    list: people.list.handler(async ({ input, context }) => {
      await office.memberId(context);
      const players = office.players();
      const query = input.query?.toLocaleLowerCase("en");
      const records = store.getMembers()
        .map((member) => office.member(member, players))
        .filter((record) => !query || [record.title, record.jobTitle, record.email].some((value) => value.toLocaleLowerCase("en").includes(query)))
        .filter((record) => !input.availability || record.availability === input.availability)
        .filter((record) => !input.presence || record.online === (input.presence === "online"))
        .filter((record) => !input.roomId || record.room?.id === input.roomId);
      return keyedPage(records, (record) => `${sortableName(record.title)}${SEPARATOR}${record.id}`, input);
    }),
    get: people.get.handler(async ({ input, context }) => {
      await office.memberId(context);
      return office.member(office.requireMember(input.memberId), office.players());
    }),
    setStatus: people.setStatus.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      const member = runtime.setAvailability(memberId, input.availability);
      events.presenceChanged(member);
      return office.member(member, office.players());
    }),
    setCharacter: people.setCharacter.handler(async ({ input, context }) => {
      const member = store.updateMemberCharacter(await office.memberId(context), input);
      await persist();
      runtime.publishMember(member);
      return member.character;
    }),
  });

  const rooms = implement(roomsContract).$context<ApiContext>().use(guard);
  const roomsRouter = implement(roomsContract).$context<ApiContext>().router({
    list: rooms.list.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      const players = office.players();
      const query = input.query?.toLocaleLowerCase("en");
      const records = store.getLayouts()
        .flatMap((layout) => layout.rooms)
        .filter((room) => !input.floorId || room.floorId === input.floorId)
        .filter((room) => !query || room.name.toLocaleLowerCase("en").includes(query))
        .map((room) => office.room(room.id, memberId, players));
      return keyedPage(records, (record) => `${sortableName(record.title)}${SEPARATOR}${record.id}`, input);
    }),
    get: rooms.get.handler(async ({ input, context }) => office.room(input.roomId, await office.memberId(context), office.players())),
  });

  const conversations = implement(conversationsContract).$context<ApiContext>().use(guard);
  const messagePage = (messages: ChatMessage[], input: { cursor?: string | undefined; limit: number }) => {
    const page = keyedPage(messages, (message) => `${newestFirst(message.createdAt)}${SEPARATOR}${String(message.sequence).padStart(10, "0")}${SEPARATOR}${message.id}`, input);
    return { items: page.items.map((message) => office.message(message)), nextCursor: page.nextCursor };
  };
  const conversationsRouter = implement(conversationsContract).$context<ApiContext>().router({
    list: conversations.list.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      const records = store.getConversations()
        .filter((conversation) => store.canAccessConversation(memberId, conversation.id))
        .filter((conversation) => !input.type || conversation.type === input.type)
        .map((conversation) => office.conversation(conversation, memberId));
      return keyedPage(records, (record) => [
        record.type === "team" ? "0" : "1",
        record.lastMessageAt ? newestFirst(record.lastMessageAt) : "9",
        sortableName(record.title),
        record.id,
      ].join(SEPARATOR), input);
    }),
    get: conversations.get.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      return office.conversation(office.readableConversation(input.conversationId, memberId), memberId);
    }),
    openDirect: conversations.openDirect.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      office.requireMember(input.memberId);
      if (input.memberId === memberId) throw new ApiError("invalid_input", "Choose someone else; a direct conversation needs another person.");
      const result = store.getOrCreateDirectConversation(memberId, input.memberId);
      if (result.created) runtime.publishConversation(result.conversation);
      setLocation(context, `/api/v1/conversations/${encodeURIComponent(result.conversation.id)}`);
      return office.conversation(result.conversation, memberId);
    }),
    messages: conversations.messages.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      office.readableConversation(input.conversationId, memberId);
      return messagePage(office.messagesOf(input.conversationId), input);
    }),
    search: conversations.search.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      const query = input.query.toLocaleLowerCase("en");
      const from = input.from ? Date.parse(input.from) : undefined;
      const to = input.to ? Date.parse(input.to) : undefined;
      const readable = new Set(store.getConversations()
        .filter((conversation) => store.canAccessConversation(memberId, conversation.id))
        .map((conversation) => conversation.id));
      const matches = store.getMessages().filter((message) => readable.has(message.conversationId)
        && (!input.conversationId || message.conversationId === input.conversationId)
        && (!input.authorId || message.userId === input.authorId)
        && (from === undefined || Date.parse(message.createdAt) >= from)
        && (to === undefined || Date.parse(message.createdAt) < to)
        && message.body.toLocaleLowerCase("en").includes(query));
      return messagePage(matches, input);
    }),
    message: conversations.message.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      const message = store.getMessages().find((candidate) => candidate.id === input.messageId);
      if (!message || !store.canAccessConversation(memberId, message.conversationId)) {
        throw new ApiError("not_found", "No such message. Find messages with list_messages or search_messages.");
      }
      return office.message(message);
    }),
    post: conversations.post.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      office.readableConversation(input.conversationId, memberId);
      const message = store.addMessage(input.conversationId, memberId, input.body);
      runtime.publishChatMessage(message);
      events.messagePosted(message);
      setLocation(context, `/api/v1/messages/${encodeURIComponent(message.id)}`);
      return office.message(message);
    }),
    postImage: conversations.postImage.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      office.readableConversation(input.conversationId, memberId);
      const source = Buffer.from(await input.image.arrayBuffer());
      const mimeType = detectImageMimeType(source);
      if (!mimeType || mimeType !== input.image.type) throw new ApiError("invalid_input", "Choose a PNG, JPEG, GIF, or WebP image.");
      const imageId = randomUUID();
      await chatImages.save(imageId, source);
      try {
        const message = store.addMessage(input.conversationId, memberId, "", [{
          id: imageId,
          type: "image",
          name: normalizeChatImageName(input.image.name, mimeType),
          mimeType,
          size: source.length,
          url: `/v1/chat/images/${imageId}`,
        }]);
        runtime.publishChatMessage(message);
        events.messagePosted(message);
        setLocation(context, `/api/v1/messages/${encodeURIComponent(message.id)}`);
        return office.message(message);
      } catch (error) {
        await chatImages.remove(imageId);
        throw error;
      }
    }),
  });

  const meetings = implement(meetingsContract).$context<ApiContext>().use(guard);
  const meetingsRouter = implement(meetingsContract).$context<ApiContext>().router({
    list: meetings.list.handler(async ({ input, context }) => {
      const memberId = await office.memberId(context);
      const records = store.getMeetings()
        .filter((meeting) => store.canViewMeeting(memberId, meeting))
        .filter((meeting) => !input.status || meeting.status === input.status)
        .filter((meeting) => !input.roomId || meeting.location.roomId === input.roomId)
        .map((meeting) => office.meeting(meeting));
      return keyedPage(records, (record) => `${MEETING_ORDER[record.status]}${SEPARATOR}${sortableName(record.title)}${SEPARATOR}${record.id}`, input);
    }),
    get: meetings.get.handler(async ({ input, context }) => office.meeting(office.visibleMeeting(input.meetingId, await office.memberId(context)))),
  });

  return { people: peopleRouter, rooms: roomsRouter, conversations: conversationsRouter, meetings: meetingsRouter };
}
