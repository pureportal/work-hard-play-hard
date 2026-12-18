import type { WebhookPublisher } from "@pureportal/webhooks";
import type { ChatMessage, Meeting, Member } from "@workhard/shared";
import type { Membership } from "../../identity/membership.js";
import { entityLinks, type EntityType } from "../contract/shared.js";
import type { Office } from "./office.js";

interface OfficeEventsOptions {
  office: Office;
  membership: Membership;
  publish: WebhookPublisher;
  reportError: (error: unknown) => void;
}

interface Subject {
  type: EntityType;
  id: string;
  title: string;
}

export class OfficeEvents {
  constructor(private readonly options: OfficeEventsOptions) {}

  messagePosted(message: ChatMessage): void {
    const { office } = this.options;
    const conversation = office.store.getConversation(message.conversationId);
    if (!conversation) return;
    const record = office.message(message);
    const readers = office.store.getMembers().filter((member) => office.store.canAccessConversation(member.id, conversation.id));
    this.publish("northstar.message.posted", { type: "message", id: message.id, title: record.title }, {
      conversationId: conversation.id,
      conversationType: conversation.type,
      authorId: message.userId,
      authorName: record.author.name,
    }, readers);
  }

  meetingChanged(meeting: Meeting, change: "started" | "ended"): void {
    const { office } = this.options;
    const record = office.meeting(meeting);
    const viewers = office.store.getMembers().filter((member) => office.store.canViewMeeting(member.id, meeting));
    this.publish(`northstar.meeting.${change}`, { type: "meeting", id: meeting.id, title: record.title }, { room: record.room }, viewers);
  }

  presenceChanged(member: Member): void {
    this.publish("northstar.presence.changed", { type: "member", id: member.id, title: member.name }, {
      memberId: member.id,
      availability: member.availability,
    }, this.options.office.store.getMembers());
  }

  private publish(type: string, subject: Subject, data: Record<string, unknown>, audience: Member[]): void {
    this.deliver(type, subject, data, audience.map((member) => member.id)).catch(this.options.reportError);
  }

  private async deliver(type: string, subject: Subject, data: Record<string, unknown>, memberIds: string[]): Promise<void> {
    const { membership, office, publish } = this.options;
    const tenantId = await membership.organizationId();
    if (!tenantId) return;
    const userIds = await membership.userIds(memberIds);
    if (userIds.length === 0) return;
    await publish({
      type,
      tenant: tenantId,
      subject: { ...entityLinks(office.options.origin, subject.type, subject.id), title: subject.title },
      data,
      audience: { tenantId, userIds },
    });
  }
}
