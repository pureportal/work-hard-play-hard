import type { SpotifyAdminSettings, SpotifyAppSettings, SpotifyStatus } from "@workhard/shared";
import { isNativeClient } from "../native-client";
import { failure, officeApi } from "./client";

const SAVE_FAILED = "Spotify settings could not be saved. Try again.";

export async function fetchSpotifyStatus(): Promise<SpotifyStatus> {
  const { data, error, response } = await officeApi.GET("/spotify-connections/current", { cache: "no-store" });
  if (!data) throw failure(error, response, "Spotify could not be loaded. Try again.");
  return data;
}

export async function connectSpotify(): Promise<string> {
  const { data, error, response } = await officeApi.POST("/spotify-connections/authorize", { body: { native: isNativeClient() } });
  if (!data) throw failure(error, response, "Spotify could not connect. Try again.");
  return data.url;
}

export async function disconnectSpotify(): Promise<SpotifyStatus> {
  const { error, response } = await officeApi.DELETE("/spotify-connections/current");
  if (error) throw failure(error, response, "Spotify could not be disconnected. Try again.");
  return fetchSpotifyStatus();
}

export async function updateSpotifyConnection(change: { sharing: boolean } | { jamUrl: string | null }): Promise<SpotifyStatus> {
  const { data, error, response } = await officeApi.PATCH("/spotify-connections/current", { body: change });
  if (!data) throw failure(error, response, SAVE_FAILED);
  return data;
}

export async function playSpotifySong(memberId: string, trackId: string): Promise<void> {
  const { error, response } = await officeApi.POST("/spotify-connections/play", { body: { memberId, trackId } });
  if (error) throw failure(error, response, "Spotify could not play this song. Try again.");
}

export async function fetchSpotifyAdminSettings(): Promise<SpotifyAdminSettings> {
  const { data, error, response } = await officeApi.GET("/spotify-settings", { cache: "no-store" });
  if (!data) throw failure(error, response, "Spotify settings could not load.");
  return data;
}

export async function updateSpotifyAdminSettings(settings: SpotifyAppSettings): Promise<SpotifyAdminSettings> {
  const { data, error, response } = await officeApi.PUT("/spotify-settings", { body: settings });
  if (!data) throw failure(error, response, SAVE_FAILED);
  return data;
}
