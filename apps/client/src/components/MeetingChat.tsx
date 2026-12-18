import { ArrowDown, MessageCircle, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { ChatMessage, Member } from "@workhard/shared";
import { Avatar } from "./Avatar";
import { ChatImage } from "./ChatImage";
import { MessageInput } from "./MessageInput";
import { MessageMarkdown } from "./MessageMarkdown";

export function MeetingChat({ messages, members, currentUserId, disabled, onSend }: {
  messages: ChatMessage[];
  members: Member[];
  currentUserId: string;
  disabled: boolean;
  onSend: (body: string) => Promise<boolean>;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const [body, setBody] = useState("");
  const [showJump, setShowJump] = useState(false);
  const sortedMessages = [...messages].sort((left, right) => left.sequence - right.sequence);
  const latestMessageId = sortedMessages.at(-1)?.id;
  const jump = () => {
    stickToBottom.current = true;
    setShowJump(false);
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  };
  useEffect(() => { if (stickToBottom.current) jump(); }, [latestMessageId]);
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const observer = new ResizeObserver(() => { if (stickToBottom.current) jump(); });
    observer.observe(list);
    return () => observer.disconnect();
  }, []);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = body.trim();
    if (disabled || !value || !await onSend(value)) return;
    jump();
    setBody((current) => current.trim() === value ? "" : current);
  };

  return <aside className="meeting-chat" aria-label="Meeting chat">
    <header><MessageCircle size={17} /><strong>Chat</strong></header>
    <div className="message-list-shell">
      <div ref={listRef} className="meeting-message-list" role="log" aria-label="Meeting messages" onScroll={(event) => {
        const list = event.currentTarget;
        const latest = list.scrollHeight - list.scrollTop - list.clientHeight <= 48;
        stickToBottom.current = latest;
        setShowJump(!latest);
      }}>
        {sortedMessages.map((message) => {
          const member = members.find((item) => item.id === message.userId);
          return <div key={message.id}>
            <Avatar member={member} className="message-avatar" />
            <div className="meeting-message-content"><strong>{message.userId === currentUserId ? "You" : member?.name}</strong>
              {message.attachments?.map((attachment) => <ChatImage className="meeting-chat-image" path={attachment.url} name={attachment.name} key={attachment.id}
                onLoad={() => { if (stickToBottom.current) jump(); }} />)}
              <MessageMarkdown text={message.body} />
            </div>
          </div>;
        })}
      </div>
      {showJump && <button className="jump-to-latest" onClick={jump}><ArrowDown size={15} />Jump to latest</button>}
    </div>
    <form onSubmit={(event) => void submit(event)}>
      <MessageInput label="Meeting message" value={body} placeholder="Message" disabled={disabled} onChange={setBody} />
      <button aria-label="Send meeting message" disabled={disabled || !body.trim()}><Send size={16} /></button>
    </form>
  </aside>;
}
