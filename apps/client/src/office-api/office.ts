import type { Availability, GameGuideState, GameGuideStatus } from "@workhard/shared";
import { failure, officeApi } from "./client";

export const OPEN_CONVERSATION_QUERY = "conversation";

export async function postMessage(conversationId: string, body: string): Promise<void> {
  const { error, response } = await officeApi.POST("/conversations/{conversationId}/messages", {
    params: { path: { conversationId } },
    body: { body },
  });
  if (error) throw failure(error, response, "Message could not be sent.");
}

export async function setStatus(availability: Availability): Promise<void> {
  const { error, response } = await officeApi.PUT("/statuses/current", { body: { availability } });
  if (error) throw failure(error, response, "Status could not be changed.");
}

export async function openDirectConversation(memberId: string): Promise<string> {
  const { data, error, response } = await officeApi.POST("/direct-conversations", { body: { memberId } });
  if (!data) throw failure(error, response, "Conversation could not be opened.");
  return data.id;
}

export async function fetchGameGuideState(): Promise<GameGuideState> {
  const { data, error, response } = await officeApi.GET("/game-guides/current", { cache: "no-store" });
  if (!data) throw failure(error, response, "Guide progress could not be loaded.");
  return data;
}

export async function saveGameGuideStatus(status: GameGuideStatus): Promise<GameGuideState> {
  const { data, error, response } = await officeApi.PUT("/game-guides/current", { body: { status }, keepalive: true });
  if (!data) throw failure(error, response, "Guide progress could not be saved.");
  return data;
}
