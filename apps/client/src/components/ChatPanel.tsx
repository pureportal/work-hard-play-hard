import { ArrowDown, Copy, Hash, Image, ImagePlus, LoaderCircle, Send, UserRound, Video } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type DragEvent, type FormEvent, type KeyboardEvent } from "react";
import type { ChatMessage, Conversation, Member } from "@workhard/shared";
import { isNativeClient } from "../native-client";
import { resolveServerUrl } from "../server-url";
import { useHorizontalWheelScroll } from "../hooks/useHorizontalWheelScroll";
import { Avatar } from "./Avatar";
import { ChatImage } from "./ChatImage";
import { MessageInput } from "./MessageInput";
import { MessageMarkdown } from "./MessageMarkdown";
import { SurfaceHeader } from "./SurfaceHeader";
import { useContextActions, type ContextAction } from "./ContextMenu";
import "../chat-panel.css";

interface ChatPanelProps {
  conversations: Conversation[];
  messages: ChatMessage[];
  members: Member[];
  currentUserId: string;
  selectedConversationId?: string | undefined;
  onConversationChange: (conversationId: string) => void;
  onSend: (conversationId: string, body: string) => Promise<boolean>;
  onSendImage: (conversationId: string, file: File) => Promise<void>;
  onClose: () => void;
}

const conversationIcons = {
  team: Hash,
  room: Hash,
  direct: UserRound,
  meeting: Video,
};

export function ChatPanel({
  conversations,
  messages,
  members,
  currentUserId,
  selectedConversationId,
  onConversationChange,
  onSend,
  onSendImage,
  onClose,
}: ChatPanelProps) {
  const [body, setBody] = useState("");
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [imageError, setImageError] = useState<string>();
  const [copyError, setCopyError] = useState<string>();
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const messageListRef = useRef<HTMLDivElement>(null);
  const conversationTabsRef = useRef<HTMLDivElement>(null);
  const scrollConversationTabs = useHorizontalWheelScroll(conversationTabsRef);
  const contextActions = useContextActions();
  const activeConversationTabRef = useRef<HTMLButtonElement>(null);
  const previousConversationIdRef = useRef<string | undefined>(undefined);
  const stickToBottomRef = useRef(true);
  const dragDepth = useRef(0);
  const selected = conversations.find((conversation) => conversation.id === selectedConversationId) ?? conversations[0];
  const selectedName = selected ? getConversationName(selected, members, currentUserId) : "";
  const visibleMessages = useMemo(
    () => messages.filter((message) => message.conversationId === selected?.id).sort((left, right) => left.sequence - right.sequence),
    [messages, selected?.id],
  );

  useEffect(() => {
    const viewport = window.visualViewport;
    const panel = panelRef.current;
    if (!viewport || !panel) return;
    const resize = () => {
      panel.style.setProperty("--chat-viewport-height", `${viewport.height}px`);
      panel.style.setProperty("--chat-viewport-top", `${viewport.offsetTop}px`);
      panel.dataset.keyboardOpen = String(viewport.scale === 1 && window.innerHeight - viewport.height > 150);
      const list = messageListRef.current;
      if (list && stickToBottomRef.current) list.scrollTop = list.scrollHeight;
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, []);

  useEffect(() => {
    const list = messageListRef.current;
    if (!list || !selected) {
      return;
    }
    const conversationChanged = previousConversationIdRef.current !== selected.id;
    if (conversationChanged || stickToBottomRef.current) {
      list.scrollTop = list.scrollHeight;
      setShowJumpToLatest(false);
    }
    previousConversationIdRef.current = selected.id;
    if (conversationChanged) {
      stickToBottomRef.current = true;
      setImageError(undefined);
    }
  }, [selected?.id, visibleMessages.length]);

  const jumpToLatest = () => {
    const list = messageListRef.current;
    if (!list) {
      return;
    }
    stickToBottomRef.current = true;
    setShowJumpToLatest(false);
    list.scrollTop = list.scrollHeight;
  };

  const navigateConversationTabs = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const lastIndex = conversations.length - 1;
    const nextIndex = event.key === "ArrowRight"
      ? (index + 1) % conversations.length
      : event.key === "ArrowLeft"
        ? (index - 1 + conversations.length) % conversations.length
        : event.key === "Home" ? 0 : event.key === "End" ? lastIndex : undefined;
    if (nextIndex === undefined) {
      return;
    }
    event.preventDefault();
    const nextTab = conversationTabsRef.current?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[nextIndex];
    nextTab?.focus();
    onConversationChange(conversations[nextIndex]!.id);
  };

  useEffect(() => {
    const tabs = conversationTabsRef.current;
    const activeTab = activeConversationTabRef.current;
    if (!tabs || !activeTab) {
      return;
    }
    const tabsRect = tabs.getBoundingClientRect();
    const activeRect = activeTab.getBoundingClientRect();
    if (activeRect.left < tabsRect.left) {
      tabs.scrollLeft += activeRect.left - tabsRect.left - 6;
    } else if (activeRect.right > tabsRect.right) {
      tabs.scrollLeft += activeRect.right - tabsRect.right + 6;
    }
  }, [selected?.id]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const form = event.currentTarget;
    const value = body.trim();
    if (!value || !selected) {
      return;
    }
    if (!await onSend(selected.id, value)) {
      return;
    }
    jumpToLatest();
    setBody((current) => current.trim() === value ? "" : current);
    form.querySelector("textarea")?.focus();
  };

  const sendImages = async (source: FileList | File[]) => {
    const files = Array.from(source);
    if (!selected || files.length === 0) {
      return;
    }
    if (files.length > 4) {
      setImageError("Send up to four images at once.");
      return;
    }
    const invalidType = files.some((file) => !["image/png", "image/jpeg", "image/gif", "image/webp"].includes(file.type));
    if (invalidType) {
      setImageError("Choose PNG, JPEG, GIF, or WebP images.");
      return;
    }
    if (files.some((file) => file.size > 5 * 1024 * 1024)) {
      setImageError("Each image must be 5 MB or smaller.");
      return;
    }
    if (uploading) {
      setImageError("Wait for the current upload to finish.");
      return;
    }
    setImageError(undefined);
    setUploading(true);
    jumpToLatest();
    try {
      for (const file of files) {
        await onSendImage(selected.id, file);
      }
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "Image could not be sent.");
    } finally {
      setUploading(false);
      if (imageInputRef.current) {
        imageInputRef.current.value = "";
      }
    }
  };

  const handleDragEnter = (event: DragEvent<HTMLElement>) => {
    if (!event.dataTransfer.types.includes("Files")) {
      return;
    }
    event.preventDefault();
    dragDepth.current += 1;
    setDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepth.current = Math.max(0, dragDepth.current - 1);
    if (dragDepth.current === 0) {
      setDragging(false);
    }
  };

  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    dragDepth.current = 0;
    setDragging(false);
    void sendImages(event.dataTransfer.files);
  };

  if (!selected) {
    return null;
  }

  return (
    <aside
      ref={panelRef}
      className={`side-panel chat-panel ${dragging ? "dragging-image" : ""}`}
      aria-label="Messages"
      onDragEnter={handleDragEnter}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <SurfaceHeader className="panel-header" title="Messages" description={selectedName} onClose={onClose} />

      <div ref={scrollConversationTabs} className="conversation-tabs" role="tablist" aria-label="Conversations">
        {conversations.map((conversation, index) => {
          const Icon = conversationIcons[conversation.type];
          return (
            <button
              key={conversation.id}
              ref={conversation.id === selected.id ? activeConversationTabRef : undefined}
              role="tab"
              aria-selected={conversation.id === selected.id}
              tabIndex={conversation.id === selected.id ? 0 : -1}
              className={conversation.id === selected.id ? "active" : ""}
              onClick={() => onConversationChange(conversation.id)}
              onKeyDown={(event) => navigateConversationTabs(event, index)}
            >
              <Icon size={15} />
              <span>{getConversationName(conversation, members, currentUserId)}</span>
              {conversation.unread > 0 && <b aria-label={`${conversation.unread} unread`}>{conversation.unread}</b>}
            </button>
          );
        })}
      </div>

      <div className="message-list-shell">
        <div
          ref={messageListRef}
          className="message-list panel-scroll"
          aria-live="polite"
          onScroll={(event) => {
            const list = event.currentTarget;
            const atLatest = list.scrollHeight - list.scrollTop - list.clientHeight <= 48;
            stickToBottomRef.current = atLatest;
            setShowJumpToLatest(!atLatest);
          }}
        >
          {visibleMessages.length === 0 && (
            <p className="panel-empty">No messages yet.</p>
          )}
          {visibleMessages.map((message, index) => {
            const member = members.find((item) => item.id === message.userId);
            const previous = visibleMessages[index - 1];
            const grouped = previous?.userId === message.userId;
            const mine = message.userId === currentUserId;
            const hasImage = Boolean(message.attachments?.length);
            return (
              <div className={`chat-message ${mine ? "mine" : ""} ${grouped ? "grouped" : ""} ${hasImage ? "has-image" : ""}`} key={message.id}
                tabIndex={0} {...contextActions(() => {
                  const actions: ContextAction[] = [];
                  if (message.body) actions.push({ label: "Copy message", icon: Copy, onSelect: () => {
                    void (async () => {
                      try {
                        await navigator.clipboard.writeText(message.body);
                        setCopyError(undefined);
                      } catch {
                        setCopyError("Could not copy message.");
                      }
                    })();
                  } });
                  if (message.attachments?.length && !isNativeClient()) actions.push({ label: "Open image", icon: Image, onSelect: () => {
                    window.open(resolveServerUrl(message.attachments![0]!.url), "_blank", "noopener,noreferrer");
                  } });
                  return actions;
                })}>
                {!grouped && !mine && (
                  <Avatar member={member} className="message-avatar" />
                )}
                <div>
                  {!grouped && (
                    <span className="message-meta">
                      <strong>{mine ? "You" : member?.name ?? "Unknown"}</strong>
                      <time>{new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(message.createdAt))}</time>
                    </span>
                  )}
                  {message.attachments?.map((attachment) => (
                    <ChatImage className="chat-image" path={attachment.url} name={attachment.name} key={attachment.id} />
                  ))}
                  {message.body && <div className="message-bubble"><MessageMarkdown text={message.body} /></div>}
                </div>
              </div>
            );
          })}
        </div>
        {copyError && <p className="composer-error" role="alert">{copyError}</p>}
        {showJumpToLatest && (
          <button className="jump-to-latest" onClick={jumpToLatest}>
            <ArrowDown size={15} aria-hidden="true" />
            Jump to latest
          </button>
        )}
      </div>

      <div className="message-composer-shell">
        <form className="message-composer" onSubmit={(event) => void submit(event)}>
          <MessageInput
            value={body}
            label={`Message ${selectedName}`}
            placeholder={`Message ${selected.type === "team" || selected.type === "room" ? "#" : ""}${selectedName}`}
            onChange={setBody}
          />
          <input
            ref={imageInputRef}
            className="sr-only"
            type="file"
            accept="image/png,image/jpeg,image/gif,image/webp"
            multiple
            aria-label="Add images"
            onChange={(event) => event.target.files && void sendImages(event.target.files)}
          />
          <button type="button" className="composer-attachment" aria-label="Add images" disabled={uploading} onClick={() => imageInputRef.current?.click()}>
            {uploading ? <LoaderCircle className="spin" size={17} /> : <ImagePlus size={17} />}
          </button>
          <button aria-label="Send message" disabled={!body.trim()}>
            <Send size={17} />
          </button>
        </form>
        {imageError && <p className="composer-error" role="alert">{imageError}</p>}
      </div>
      {dragging && <div className="image-drop-target">Drop images</div>}
    </aside>
  );
}

function getConversationName(conversation: Conversation, members: Member[], currentUserId: string): string {
  if (conversation.type !== "direct") {
    return conversation.name;
  }
  const peerId = conversation.participantIds?.find((userId) => userId !== currentUserId);
  return members.find((member) => member.id === peerId)?.name ?? conversation.name;
}
